-- Phase 3 usage refunds + get_usage v2 (docs/product-logic.md sections 2.3 and 4).

alter table public.jobs
  add column usage_charges     jsonb,           -- [{ metric, amount, period_start }] charged with this job
  add column usage_refunded_at timestamptz;

create function private.job_usage_charges(p_job public.jobs)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind    public.material_kind;
  v_seconds integer;
  v_out     jsonb := '[]'::jsonb;
begin
  case p_job.kind
    when 'process_material' then
      select m.kind, m.duration_seconds into v_kind, v_seconds from public.materials m where m.id = p_job.material_id;
      if v_kind = 'recording' then
        if coalesce(v_seconds, 0) > 0 then
          v_out := jsonb_build_array(jsonb_build_object('metric', 'lecture_seconds', 'amount', v_seconds,
                     'period_start', private.period_start(p_job.user_id, 'lecture_seconds')));
        end if;
      elsif v_kind is not null then
        v_out := jsonb_build_array(jsonb_build_object('metric', 'uploads', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'uploads')));
      end if;
    when 'generate_study_set' then
      v_out := jsonb_build_array(jsonb_build_object('metric', 'generations', 'amount', 1,
                 'period_start', private.period_start(p_job.user_id, 'generations')));
      if p_job.input ->> 'kind' = 'podcast' then
        v_out := v_out || jsonb_build_object('metric', 'podcasts', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'podcasts'));
      elsif p_job.input ->> 'kind' = 'written_test' then
        v_out := v_out || jsonb_build_object('metric', 'written_tests', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'written_tests'));
      end if;
    when 'tutor_reply' then
      v_out := jsonb_build_array(jsonb_build_object('metric', 'tutor_messages', 'amount', 1,
                 'period_start', private.period_start(p_job.user_id, 'tutor_messages')));
    else
      null;
  end case;
  return v_out;
end $$;

create function private.set_job_usage_charges()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.usage_charges is null then new.usage_charges := private.job_usage_charges(new); end if;
  return new;
end $$;
create trigger jobs_usage_charges before insert on public.jobs
  for each row execute function private.set_job_usage_charges();

create function private.refund_job_usage(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job  public.jobs;
  v_code text;
  v_c    jsonb;
begin
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found then return jsonb_build_object('refunded', false, 'reason', 'not_found'); end if;
  if v_job.usage_refunded_at is not null then return jsonb_build_object('refunded', false, 'reason', 'already_refunded'); end if;
  if v_job.status <> 'failed' then return jsonb_build_object('refunded', false, 'reason', 'not_failed'); end if;
  v_code := split_part(coalesce(v_job.error, ''), ':', 1);
  if v_code in ('quota_exceeded', 'not_found') then
    return jsonb_build_object('refunded', false, 'reason', 'not_refundable', 'code', v_code);
  end if;

  for v_c in select value from jsonb_array_elements(coalesce(v_job.usage_charges, '[]'::jsonb)) loop
    update public.usage_counters u
    set used = greatest(u.used - (v_c ->> 'amount')::bigint, 0), updated_at = now()
    where u.user_id = v_job.user_id
      and u.metric = (v_c ->> 'metric')::public.usage_metric
      and u.period_start = (v_c ->> 'period_start')::date;
  end loop;
  update public.jobs set usage_refunded_at = now() where id = p_job_id;
  return jsonb_build_object('refunded', true, 'charges', coalesce(v_job.usage_charges, '[]'::jsonb));
end $$;

-- Service-role entry point for workers (JobHandle.fail) and apps/web (tutor route, via JobHandle).
create function public.refund_job_usage(p_job_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select private.refund_job_usage(p_job_id);
$$;

-- fail_stale_jobs (20261202000100) + a refund for every job it fails.
create or replace function private.fail_stale_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs; v_n integer := 0;
begin
  for v_job in
    select * from public.jobs j
    where (j.kind = 'tutor_reply' and j.status in ('queued', 'running') and j.updated_at < now() - interval '15 minutes')
       or (j.kind <> 'tutor_reply' and j.status = 'queued' and j.created_at < now() - interval '6 hours')
       or (j.kind <> 'tutor_reply' and j.status = 'running' and j.updated_at < now() - interval '2 hours')
    for update skip locked
  loop
    update public.jobs
    set status = 'failed', error = 'dispatch_timeout: no worker finished this job', finished_at = now()
    where id = v_job.id;
    case v_job.kind
      when 'process_material' then
        update public.materials set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.material_id and status in ('uploaded', 'processing');
      when 'generate_study_set' then
        update public.study_sets set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.study_set_id and status in ('queued', 'generating');
      when 'grade_test_answer' then
        update public.test_answers set status = 'failed', graded_at = now()
        where id = (v_job.input ->> 'test_answer_id')::uuid and status = 'submitted';
      when 'tutor_reply' then
        update public.tutor_messages set status = 'failed', error = 'dispatch_timeout'
        where id = (v_job.input ->> 'assistant_message_id')::uuid and status in ('pending', 'streaming');
      else null;
    end case;
    perform private.refund_job_usage(v_job.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- get_usage v2: adds is_trial and per-metric remaining / resets_at / month_used (additive to v1).
create or replace function public.get_usage()
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_plan  public.plan;
  v_ent   public.entitlements;
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  v_plan := private.effective_plan(v_uid);
  select * into v_ent from public.entitlements e where e.user_id = v_uid;

  return jsonb_build_object(
    'plan', v_plan,
    'billing_period', v_ent.billing_period,
    'store', v_ent.store,
    'status', v_ent.status,
    'current_period_end', v_ent.current_period_end,
    'will_renew', v_ent.will_renew,
    'is_trial', coalesce((to_jsonb(v_ent) ->> 'is_trial')::boolean, false),   -- column added by migration A
    'metrics', (
      select jsonb_object_agg(x.metric, jsonb_build_object(
        'used', x.used,
        'limit', x.limit_value,                                     -- null = unlimited
        'period', x.period,
        'remaining', case when x.limit_value is null then null else greatest(x.limit_value - x.used, 0) end,
        'resets_at', case x.period
                       when 'day'   then (x.period_start + 1)::timestamp at time zone 'UTC'
                       when 'month' then (x.period_start + interval '1 month') at time zone 'UTC' end,
        'month_used', x.month_used))
      from (
        select m.metric, l.limit_value, private.metric_period(m.metric) as period,
               private.period_start(v_uid, m.metric) as period_start,
               case when m.metric = 'courses'
                    then (select count(*) from public.courses c where c.user_id = v_uid and not c.is_archived)
                    else coalesce((select u.used from public.usage_counters u
                                   where u.user_id = v_uid and u.metric = m.metric
                                     and u.period_start = private.period_start(v_uid, m.metric)), 0) end as used,
               case when m.metric = 'courses'
                    then (select count(*) from public.courses c where c.user_id = v_uid and not c.is_archived)
                    else coalesce((select sum(u.used) from public.usage_counters u
                                   where u.user_id = v_uid and u.metric = m.metric and u.period_start >= v_month), 0)
               end as month_used
        from unnest(enum_range(null::public.usage_metric)) as m(metric)
        left join public.plan_limits l on l.plan = v_plan and l.metric = m.metric) x)
  );
end $$;

revoke execute on function
  private.job_usage_charges(public.jobs), private.set_job_usage_charges(), private.refund_job_usage(uuid),
  public.refund_job_usage(uuid)
from public, anon, authenticated;
grant execute on function private.refund_job_usage(uuid), public.refund_job_usage(uuid) to service_role;
