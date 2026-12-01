-- supabase/migrations/0013_audit_hardening.sql
-- Hardening pass (2026-11-30). Forward-only and safe on existing data:
-- nothing here rewrites, deletes or re-checks rows that are already stored.

-- 1. profiles.timezone must be an IANA zone name.
--    Postgres also accepts POSIX strings such as '+05:30' or 'UTC+5', whose sign is the
--    inverse of what JS assumes, so the JS and SQL "today" could disagree. The rule runs in
--    the existing validate_profile trigger and only when the timezone is inserted or
--    CHANGED: a legacy row with an odd value can still update its other columns (a
--    CHECK ... NOT VALID would re-check the whole row on every update).
--    Names are compared case-insensitively, as Postgres resolves them.
create or replace function public.validate_profile() returns trigger language plpgsql as $$
declare
  v_tz_changed boolean;
begin
  perform now() at time zone new.timezone;   -- raises on an invalid name (0003)

  if tg_op = 'INSERT' then
    v_tz_changed := true;
  else
    v_tz_changed := new.timezone is distinct from old.timezone;
  end if;

  if v_tz_changed and not exists (
    select 1 from pg_catalog.pg_timezone_names tzn
     where lower(tzn.name) = lower(new.timezone)
  ) then
    raise exception 'timezone must be an IANA time zone name' using errcode = '22023';
  end if;

  return new;
end $$;

-- 2. One friendship row per unordered pair, so concurrent A->B and B->A requests
--    cannot both insert. Created only when no duplicate pair exists yet; otherwise a
--    WARNING is printed and nothing else changes. After removing duplicates, run:
--      create unique index friendships_pair_uniq on public.friendships
--        (least(user_id, friend_id), greatest(user_id, friend_id));
do $$
begin
  if exists (
    select 1
      from public.friendships
     group by least(user_id, friend_id), greatest(user_id, friend_id)
    having count(*) > 1
  ) then
    raise warning 'friendships_pair_uniq not created: duplicate user pairs exist';
  else
    create unique index if not exists friendships_pair_uniq
      on public.friendships (least(user_id, friend_id), greatest(user_id, friend_id));
  end if;
end $$;

-- 3. Database size for the daily free-tier storage warning (500 MB on Supabase Free).
--    Server-only: callable by service_role through RPC, not by anon or authenticated.
create or replace function public.db_size_bytes()
returns bigint language sql stable security definer set search_path = public as $$
  select pg_database_size(current_database());
$$;
revoke execute on function public.db_size_bytes() from public, anon, authenticated;
grant  execute on function public.db_size_bytes() to service_role;
