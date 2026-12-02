-- Job dispatch: jobs -> Trigger.dev REST API via pg_net, with a pg_cron safety net. See docs/ai-pipeline.md section 4.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;

alter table public.jobs
  add column dispatched_at  timestamptz,
  add column dispatch_count smallint not null default 0 check (dispatch_count >= 0);

create index jobs_queued_created_idx on public.jobs (created_at) where status = 'queued';

-- Trigger.dev task id for a job (mirror: workers/src/lib/contracts.ts taskIdForJob). null = not dispatched.
create function private.job_task_id(p_kind public.job_kind, p_input jsonb)
returns text language sql immutable set search_path = '' as $$
  select case p_kind
    when 'process_material'   then 'process-material'
    when 'generate_study_set' then case when p_input ->> 'kind' = 'podcast' then 'generate-podcast'
                                        else 'generate-study-set' end
    when 'grade_test_answer'  then 'grade-test-answer'
    when 'generate_plan'      then 'generate-plan'
    else null end;   -- tutor_reply: produced by the apps/web streaming route
$$;

-- Generate jobs wait until none of their materials is still uploading/uploaded/processing.
create function private.job_ready_to_dispatch(p_job public.jobs)
returns boolean language sql stable set search_path = '' as $$
  select p_job.kind <> 'generate_study_set'
      or not exists (
        select 1 from public.study_set_materials ssm
        join public.materials m on m.id = ssm.material_id
        where ssm.study_set_id = p_job.study_set_id
          and m.status in ('uploading', 'uploaded', 'processing'));
$$;

-- Send one queued job to Trigger.dev. Returns true when a request was queued.
create function private.dispatch_job(p_job_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_job  public.jobs;
  v_task text;
  v_url  text;
  v_key  text;
begin
  select * into v_job from public.jobs where id = p_job_id for update skip locked;
  if not found or v_job.status <> 'queued' then return false; end if;
  v_task := private.job_task_id(v_job.kind, v_job.input);
  if v_task is null or not private.job_ready_to_dispatch(v_job) then return false; end if;

  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'trigger_api_url';
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'trigger_secret_key';
  if v_key is null then
    raise warning 'dispatch_job: vault secret trigger_secret_key is missing; job % stays queued', p_job_id;
    return false;
  end if;

  perform net.http_post(
    url     := rtrim(coalesce(v_url, 'https://api.trigger.dev'), '/') || '/api/v1/tasks/' || v_task || '/trigger',
    body    := jsonb_build_object(
                 'payload', jsonb_build_object('jobId', v_job.id),
                 'options', jsonb_build_object(
                   'idempotencyKey', 'job:' || v_job.id::text,
                   'concurrencyKey', case when v_job.kind = 'generate_study_set'
                                          then coalesce(v_job.batch_id, v_job.id)::text
                                          else v_job.user_id::text end,
                   'tags', jsonb_build_array('job:' || v_job.id::text, 'kind:' || v_job.kind::text))),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    timeout_milliseconds := 10000);

  update public.jobs set dispatched_at = now(), dispatch_count = dispatch_count + 1 where id = v_job.id;
  return true;
end $$;

create function private.on_job_inserted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.dispatch_job(new.id);
  return null;
end $$;
create trigger jobs_dispatch after insert on public.jobs
  for each row when (new.status = 'queued') execute function private.on_job_inserted();

-- A material finished (ready/failed): dispatch the generate jobs that were waiting for it.
create function private.on_material_settled()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_job uuid;
begin
  for v_job in
    select j.id from public.study_set_materials ssm
    join public.jobs j on j.study_set_id = ssm.study_set_id
    where ssm.material_id = new.id and j.status = 'queued' and j.kind = 'generate_study_set'
  loop
    perform private.dispatch_job(v_job);
  end loop;
  return null;
end $$;
create trigger materials_settled_dispatch after update of status on public.materials
  for each row when (new.status in ('ready', 'failed') and old.status is distinct from new.status)
  execute function private.on_material_settled();

-- Cron: re-send queued jobs whose request was lost (idempotent thanks to the idempotency key).
create function private.redispatch_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n integer := 0;
begin
  for v_id in
    select j.id from public.jobs j
    where j.status = 'queued' and j.kind <> 'tutor_reply'
      and j.created_at < now() - interval '2 minutes'
      and (j.dispatched_at is null or j.dispatched_at < now() - interval '5 minutes')
    order by j.created_at
    limit 200
  loop
    if private.dispatch_job(v_id) then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

-- Cron: fail jobs no worker will finish, and mirror the failure onto the target (as workers/src/lib/jobs.ts does).
create function private.fail_stale_jobs()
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
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function
  private.job_task_id(public.job_kind, jsonb), private.job_ready_to_dispatch(public.jobs),
  private.dispatch_job(uuid), private.on_job_inserted(), private.on_material_settled(),
  private.redispatch_jobs(), private.fail_stale_jobs()
from public, anon, authenticated;
grant execute on function private.dispatch_job(uuid), private.redispatch_jobs(), private.fail_stale_jobs() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('stoodley-jobs-redispatch', '* * * * *',
                          'select private.redispatch_jobs(); select private.fail_stale_jobs();');
  end if;
end $$;
