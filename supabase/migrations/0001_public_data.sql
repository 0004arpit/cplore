alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
-- NOTE: Postgres gives EXECUTE to PUBLIC on new functions by default and a
-- schema-level default cannot remove that, so every function below that must
-- stay private also gets an explicit REVOKE.

create table public.contests (
  id               text primary key,                 -- 'cf:1900'
  platform         text not null default 'codeforces',
  name             text not null,
  type             text,                             -- CF / ICPC / IOI
  division         text,                             -- div1 div2 div3 div4 div1_2 edu global codeton kotlin april_fools other
  phase            text not null,                    -- BEFORE CODING PENDING_SYSTEM_TEST SYSTEM_TEST FINISHED
  start_time       timestamptz,                      -- UTC
  duration_seconds int,                              -- kept for calendar/ICS, not shown in the analyzer
  url              text not null,
  revision         int not null default 0,           -- bumped on reschedule
  updated_at       timestamptz not null default now()
);
create index contests_start_idx on public.contests (start_time desc);
create index contests_div_idx   on public.contests (platform, division);

create function public.bump_contest_revision() returns trigger language plpgsql as $$
begin
  if new.start_time is distinct from old.start_time
     or new.duration_seconds is distinct from old.duration_seconds then
    new.revision := old.revision + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger contests_revision before update on public.contests
  for each row execute function public.bump_contest_revision();

create table public.problems (
  id            text primary key,                    -- 'cf:1850:C1'
  platform      text not null default 'codeforces',
  contest_id    text not null references public.contests(id) on delete cascade,
  problem_index text not null,                       -- 'C', 'C1', 'F2'
  position      smallint not null,                   -- 1=A 2=B 3=C (B1/B2 -> 2)
  name          text not null,
  rating        int,                                 -- NULL = unrated
  tags          text[] not null default '{}',
  solved_count  int not null default 0,              -- GLOBAL solves
  contest_start timestamptz,                         -- denormalised from contests
  division      text,                                -- denormalised from contests
  canonical_id  text not null,                       -- twin group representative
  url           text not null,
  updated_at    timestamptz not null default now()
);
create index problems_filter_idx    on public.problems (platform, rating);
create index problems_tags_idx      on public.problems using gin (tags);
create index problems_contest_idx   on public.problems (contest_id);
create index problems_canonical_idx on public.problems (canonical_id);
create index problems_start_idx     on public.problems (contest_start desc);

-- Twins = same lower(name) AND same contest start time.
-- The sync inserts canonical_id = id, upserts WITHOUT touching canonical_id,
-- then calls this once per sync.
create function public.recompute_canonical_ids() returns void language sql as $$
  update public.problems p
     set canonical_id = c.canon
    from (select id,
                 first_value(id) over (partition by lower(name), contest_start order by id) as canon
            from public.problems
           where contest_start is not null) c
   where p.id = c.id and p.canonical_id is distinct from c.canon;
$$;
revoke execute on function public.recompute_canonical_ids() from public, anon, authenticated;
grant  execute on function public.recompute_canonical_ids() to service_role;

-- Computed summary for ANY searched handle. Server-only.
create table public.handle_cache (
  platform           text not null default 'codeforces',
  handle             text not null check (handle = lower(handle)),
  display_handle     text,
  not_found          boolean not null default false,  -- negative cache
  profile            jsonb,                           -- slim user.info
  rating_history     jsonb,                           -- slim user.rating
  info_fetched_at    timestamptz,                     -- user.info/rating refreshed (6 h rule)
  attended           jsonb not null default '{}',     -- {"cf:1900":"CV", ...} modes C/O/V
  stats              jsonb not null default '{}',     -- canonical_id -> {n,fa,ac,am,at,f}
  last_submission_id bigint,                          -- cursor (persisted prefix only, 7.5)
  fetched_at         timestamptz not null default now(),
  full_rebuilt_at    timestamptz not null default now(),
  primary key (platform, handle),
  check (pg_column_size(stats) < 3000000)
);
create index handle_cache_fetched_idx on public.handle_cache (fetched_at);

create table public.sync_state (
  key        text primary key,
  value      jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.contests     enable row level security;
alter table public.problems     enable row level security;
alter table public.handle_cache enable row level security;
alter table public.sync_state   enable row level security;

grant select on public.contests, public.problems to anon, authenticated;
create policy contests_read on public.contests for select to anon, authenticated using (true);
create policy problems_read on public.problems for select to anon, authenticated using (true);
-- handle_cache and sync_state: RLS on, NO policies, NO grants -> service_role only.

