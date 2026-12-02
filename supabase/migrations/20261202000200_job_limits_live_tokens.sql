-- Phase 2 fixes: (F9) job limits only count jobs a worker will run; (F7) live Deepgram token mints are limited.

-- ===== F9: kinds that have no worker yet must not fill the per-learner job limit or be re-sent forever =====
-- tutor_reply is produced by the apps/web streaming route, generate_plan has no task yet.
-- When the planner task exists, remove 'generate_plan' here (and nowhere else).
create function private.job_has_worker(p_kind public.job_kind)
returns boolean language sql immutable set search_path = '' as $$
  select p_kind not in ('generate_plan', 'tutor_reply');
$$;

create or replace function private.enqueue_job(
  p_user_id uuid, p_kind public.job_kind, p_input jsonb,
  p_course_id uuid default null, p_material_id uuid default null,
  p_study_set_id uuid default null, p_batch_id uuid default null)
returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  -- one learner cannot fill the shared worker queue: cap their unfinished jobs that a worker will run
  perform pg_advisory_xact_lock(hashtextextended('jobs:' || p_user_id::text, 0));
  if (select count(*) from public.jobs j
      where j.user_id = p_user_id and j.status in ('queued', 'running')
        and private.job_has_worker(j.kind)) >= 20 then
    raise exception 'too_many_jobs' using errcode = 'P0001', hint = 'wait';
  end if;
  insert into public.jobs (user_id, kind, input, course_id, material_id, study_set_id, batch_id)
  values (p_user_id, p_kind, p_input, p_course_id, p_material_id, p_study_set_id, p_batch_id)
  returning id into v_id;
  return v_id;
end $$;

-- Re-send queued jobs whose request was lost, at most 12 times per job (about an hour), and never kinds without a worker.
create or replace function private.redispatch_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n integer := 0;
begin
  for v_id in
    select j.id from public.jobs j
    where j.status = 'queued' and private.job_has_worker(j.kind)
      and j.dispatch_count < 12
      and j.created_at < now() - interval '2 minutes'
      and (j.dispatched_at is null or j.dispatched_at < now() - interval '5 minutes')
    order by j.created_at
    limit 200
  loop
    if private.dispatch_job(v_id) then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

revoke execute on function private.job_has_worker(public.job_kind) from public, anon, authenticated;
grant execute on function private.job_has_worker(public.job_kind) to service_role;

-- ===== F7: live Deepgram tokens. A token only gates opening the WebSocket, so mints are counted per material and per learner =====
alter table public.materials
  add column live_token_mints   smallint not null default 0 check (live_token_mints >= 0),   -- server
  add column live_token_last_at timestamptz;                                                  -- server

-- Called by POST /api/deepgram/token right before it asks Deepgram for a token. Raises:
--   too_many_tokens (hint 'cooldown' | 'material' | 'user'), not_recording, material_not_found, not_authenticated.
create function public.reserve_live_token(p_material_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_row    public.materials;
  v_recent bigint;
  c_max_per_material constant integer := 10;
  c_max_per_user_day constant integer := 40;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_row from public.materials m
  where m.id = p_material_id and m.user_id = v_uid
  for update;
  if not found then raise exception 'material_not_found' using errcode = 'P0002'; end if;
  if v_row.kind <> 'recording' or v_row.status <> 'uploading' then
    raise exception 'not_recording' using errcode = 'P0001';
  end if;

  if v_row.live_token_last_at is not null and v_row.live_token_last_at > now() - interval '5 seconds' then
    raise exception 'too_many_tokens' using errcode = 'P0001', hint = 'cooldown';
  end if;
  if v_row.live_token_mints >= c_max_per_material then
    raise exception 'too_many_tokens' using errcode = 'P0001', hint = 'material';
  end if;
  select coalesce(sum(m.live_token_mints), 0) into v_recent
  from public.materials m
  where m.user_id = v_uid and m.kind = 'recording' and m.created_at > now() - interval '24 hours';
  if v_recent >= c_max_per_user_day then
    raise exception 'too_many_tokens' using errcode = 'P0001', hint = 'user';
  end if;

  update public.materials
  set live_token_mints = live_token_mints + 1, live_token_last_at = now()
  where id = v_row.id;
  return jsonb_build_object('mints', v_row.live_token_mints + 1, 'max_mints', c_max_per_material);
end $$;

revoke execute on function public.reserve_live_token(uuid) from public, anon;
grant execute on function public.reserve_live_token(uuid) to authenticated;
