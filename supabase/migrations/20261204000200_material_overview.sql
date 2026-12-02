-- Material list rows across courses (Library "Videos" section): materials joined with their course, without the
-- heavy columns (transcript, text_content). Same pattern as study_set_overview: a security_invoker view, so RLS on
-- materials and courses applies to the caller (docs/database.md 13.2).

create view public.material_overview with (security_invoker = true) as
select
  m.id, m.user_id, m.course_id,
  c.name as course_name, c.code as course_code, c.color as course_color, c.is_archived as course_is_archived,
  m.kind, m.status, m.title, m.source_url, m.storage_path, m.mime_type, m.size_bytes, m.page_count,
  m.duration_seconds, m.recorded_at, m.progress, m.error, m.processed_at, m.created_at, m.updated_at
from public.materials m
join public.courses c on c.id = m.course_id;

revoke all on public.material_overview from anon, authenticated;
grant select on public.material_overview to authenticated;

-- "Newest media first" across every course of one learner.
create index materials_user_media_idx on public.materials (user_id, created_at desc)
  where kind in ('audio', 'video', 'recording');
