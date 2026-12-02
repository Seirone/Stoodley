-- School on the profile (Settings > Profile; docs/database.md 13.3). Optional, 1..120 characters, stored trimmed (clients send null to clear).

alter table public.profiles
  add column school text
    check (char_length(school) between 1 and 120 and school = btrim(school));

grant update (school) on public.profiles to authenticated;
