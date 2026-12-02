-- Link import: YouTube and direct audio/video links as materials (docs/ai-pipeline.md 5.1 "Links", docs/database.md 13.1).
-- A material now has exactly one source: an uploaded file (storage_path), typed text (text_content) or a link
-- (source_url). A link material is audio or video, never has a Storage object, and is processed by the same
-- process_material job (the worker transcribes direct media by URL with Deepgram, or reads YouTube captions).
-- The link is classified by @stoodley/core classifyLink(); the worker re-classifies it and fails anything it
-- cannot read (a hand-crafted kind/URL pair gains nothing).

alter table public.materials
  add column source_url text
    check (char_length(source_url) between 12 and 2048
           and source_url ~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$');

alter table public.materials
  add constraint materials_source_url_shape check (
    source_url is null
    or (kind in ('audio', 'video') and storage_path is null and text_content is null));

-- Step 1 and 2 in one call for links: checks course ownership and the uploads quota, charges one upload, inserts the
-- material as 'uploaded' and queues processing exactly like finish_material_upload.
-- p_title null = take the title from the source (YouTube title) when the worker can; until then a placeholder.
-- Returns { material: materials row, job_id }. Raises not_authenticated, course_not_found, invalid_url,
-- unsupported_link, quota_exceeded (details = { metric, limit, used, plan }), too_many_jobs.
create function public.create_link_material(
  p_course_id uuid,
  p_url       text,
  p_kind      public.material_kind,
  p_title     text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_url   text := btrim(coalesce(p_url, ''));
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_row   public.materials;
  v_job   uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  perform 1 from public.courses c where c.id = p_course_id and c.user_id = v_uid and not c.is_archived;
  if not found then raise exception 'course_not_found' using errcode = 'P0002'; end if;

  if char_length(v_url) not between 12 and 2048
     or v_url !~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$' then
    raise exception 'invalid_url' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('audio', 'video') then
    raise exception 'unsupported_link' using errcode = '22023';
  end if;
  if v_title is not null and char_length(v_title) > 200 then
    raise exception 'invalid_title' using errcode = '22023';
  end if;

  perform private.assert_quota(v_uid, 'uploads', 1);

  insert into public.materials (user_id, course_id, kind, title, source_url, status)
  values (v_uid, p_course_id, p_kind,
          coalesce(v_title, case p_kind when 'video' then 'Video link' else 'Audio link' end),
          v_url, 'uploaded')
  returning * into v_row;

  perform private.bump_usage(v_uid, 'uploads', 1);
  v_job := private.enqueue_job(v_uid, 'process_material',
             jsonb_build_object('material_id', v_row.id, 'title_from_source', v_title is null),
             p_course_id, v_row.id);

  return jsonb_build_object('material', to_jsonb(v_row), 'job_id', v_job);
end $$;

revoke execute on function public.create_link_material(uuid, text, public.material_kind, text) from public, anon;
grant execute on function public.create_link_material(uuid, text, public.material_kind, text) to authenticated;
