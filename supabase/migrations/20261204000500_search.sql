-- Library search (docs/database.md 13.5): the learner's courses (name, code), materials (title), study sets (title) and topics (name).
-- Case- and accent-insensitive substring match, ranked: exact > prefix > word prefix > substring, then courses,
-- study sets, materials, topics, then newest. No extension needed: only `vector` is enabled, and one learner's rows
-- are few (bounded by the per-table user_id indexes), so a folded LIKE over them is cheap; pg_trgm would only pay off
-- for cross-learner scans, which RLS rules out anyway.
-- SECURITY INVOKER: RLS on every table applies, plus an explicit user_id filter so the planner uses the indexes.

-- Lower-case, Latin accents folded (translate, so no `unaccent` dependency; immutable).
create function private.search_fold(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select lower(translate(coalesce(p, ''),
    'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿŠšŽžĆćČčĐđŁłŃńŚśŹźŻżĘęĄąŐőŰűĞğİıŞşŘřŤťŮůĚěŇň',
    'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyySsZzCcCcDdLlNnSsZzZzEeAaOoUuGgIiSsRrTtUuEeNn'));
$$;

-- 0 exact, 1 prefix, 2 word prefix, 3 substring, null no match. p_term is already folded.
create function private.search_rank(p_value text, p_term text)
returns integer language sql immutable parallel safe set search_path = '' as $$
  select case
    when p_value is null or p_term = '' then null
    when private.search_fold(p_value) = p_term then 0
    when starts_with(private.search_fold(p_value), p_term) then 1
    when strpos(private.search_fold(p_value), ' ' || p_term) > 0
      or strpos(private.search_fold(p_value), '-' || p_term) > 0
      or strpos(private.search_fold(p_value), '(' || p_term) > 0 then 2
    when strpos(private.search_fold(p_value), p_term) > 0 then 3
  end;
$$;

-- Returns at most `max` (1..50, default 20) rows; a query shorter than 2 characters (after trimming) returns nothing.
--   type          'course' | 'material' | 'study_set' | 'topic'
--   title         course name / material title / study set title / topic name
--   subtitle      courses: "code · term" (null when both are empty); others: the course name
--   kind          materials: material_kind; study sets: study_set_kind; courses and topics: null
-- Skipped: materials still 'uploading', failed study sets. Archived courses (and their content) rank last.
create function public.search_library(q text, max integer default 20)
returns table (
  type         text,
  id           uuid,
  title        text,
  subtitle     text,
  course_id    uuid,
  course_name  text,
  course_color text,
  kind         text)
language sql stable security invoker set search_path = '' as $$
  with p as (
    select private.search_fold(btrim(search_library.q)) as term,
           auth.uid() as uid,
           least(greatest(coalesce(search_library.max, 20), 1), 50) as lim
  ),
  hits as (
    select 'course'::text as type, c.id, c.name as title,
           nullif(concat_ws(' · ', nullif(c.code, ''), nullif(c.term, '')), '') as subtitle,
           c.id as course_id, c.name as course_name, c.color as course_color, null::text as kind,
           least(private.search_rank(c.name, p.term), private.search_rank(c.code, p.term)) as rnk,
           0 as type_order, c.is_archived as archived, c.created_at as ts
    from p join public.courses c on c.user_id = p.uid
    union all
    select 'study_set', s.id, s.title, c.name, c.id, c.name, c.color, s.kind::text,
           private.search_rank(s.title, p.term), 1, c.is_archived, s.created_at
    from p join public.study_sets s on s.user_id = p.uid
    join public.courses c on c.id = s.course_id
    where s.status <> 'failed'
    union all
    select 'material', m.id, m.title, c.name, c.id, c.name, c.color, m.kind::text,
           private.search_rank(m.title, p.term), 2, c.is_archived, m.created_at
    from p join public.materials m on m.user_id = p.uid
    join public.courses c on c.id = m.course_id
    where m.status <> 'uploading'
    union all
    select 'topic', t.id, t.name, c.name, c.id, c.name, c.color, null::text,
           private.search_rank(t.name, p.term), 3, c.is_archived, t.created_at
    from p join public.topics t on t.user_id = p.uid
    join public.courses c on c.id = t.course_id
  )
  select h.type, h.id, h.title, h.subtitle, h.course_id, h.course_name, h.course_color, h.kind
  from hits h, p
  where char_length(p.term) >= 2 and p.uid is not null and h.rnk is not null
  order by h.archived, h.rnk, h.type_order, h.ts desc, h.id
  limit (select lim from p);
$$;

revoke execute on function private.search_fold(text), private.search_rank(text, text) from public, anon;
grant execute on function private.search_fold(text), private.search_rank(text, text) to authenticated, service_role;
revoke execute on function public.search_library(text, integer) from public, anon;
grant execute on function public.search_library(text, integer) to authenticated;
