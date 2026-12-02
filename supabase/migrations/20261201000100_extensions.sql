-- Extensions, private schema, enums, updated_at trigger
-- Source: docs/database.md section 1

create extension if not exists vector with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Supabase grants EXECUTE on new public functions to anon by default; stop that.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

create type public.study_level        as enum ('high_school', 'college', 'grad_school', 'professional_cert', 'other');
create type public.difficulty         as enum ('easy', 'medium', 'hard');
create type public.theme_preference   as enum ('light', 'dark', 'system');
create type public.plan               as enum ('free', 'pro');
create type public.billing_period     as enum ('monthly', 'yearly');
create type public.usage_metric       as enum ('courses', 'uploads', 'lecture_seconds', 'tutor_messages', 'podcasts', 'written_tests', 'generations');
create type public.material_kind      as enum ('pdf', 'slides', 'doc', 'audio', 'video', 'image', 'text', 'recording');
create type public.material_status    as enum ('uploading', 'uploaded', 'processing', 'ready', 'failed');
create type public.study_set_kind     as enum ('notes', 'flashcards', 'quiz', 'written_test', 'lesson', 'podcast');
create type public.study_set_status   as enum ('queued', 'generating', 'ready', 'failed');
create type public.podcast_style      as enum ('casual_chat', 'deep_dive', 'exam_review');
create type public.test_answer_status as enum ('draft', 'submitted', 'graded', 'failed');
create type public.tutor_role         as enum ('user', 'assistant');
create type public.tutor_message_status as enum ('pending', 'streaming', 'complete', 'failed');
create type public.job_kind           as enum ('process_material', 'generate_study_set', 'grade_test_answer', 'tutor_reply', 'generate_plan');
create type public.job_status         as enum ('queued', 'running', 'succeeded', 'failed', 'canceled');
create type public.push_platform      as enum ('ios', 'android', 'web');

-- Generic updated_at trigger (plpgsql, so it can be created before the tables).
create function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

