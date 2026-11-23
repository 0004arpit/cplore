create table public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  display_name          text check (char_length(display_name) <= 80),
  timezone              text not null default 'UTC'
                          check (char_length(timezone) between 1 and 64),
  alerts_enabled        boolean  not null default false,
  alert_hour            smallint not null default 8 check (alert_hour between 0 and 23),
  alert_one_hour_before boolean  not null default true,
  alert_divisions       text[]   not null
                          default '{div1,div1_2,div2,div3,div4,edu,global,codeton,kotlin,april_fools,other}'
                          check (alert_divisions <@ array['div1','div1_2','div2','div3','div4',
                                 'edu','global','codeton','kotlin','april_fools','other']),
  created_at            timestamptz not null default now()
);
-- NO email column: the app never needs it now (alerts go to Telegram).

create function public.validate_profile() returns trigger language plpgsql as $$
begin
  perform now() at time zone new.timezone;   -- raises on an invalid IANA name
  return new;
end $$;
create trigger profiles_validate before insert or update on public.profiles
  for each row execute function public.validate_profile();

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(new.raw_user_meta_data->>'full_name', 80))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
grant update (display_name, timezone, alerts_enabled, alert_hour,
              alert_one_hour_before, alert_divisions) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- No insert/delete from the browser. Account deletion: section 14.

create table public.linked_handles (
  id                bigint generated always as identity primary key,
  user_id           uuid not null references public.profiles(id) on delete cascade,
  platform          text not null check (platform in ('codeforces','atcoder','leetcode','codechef')),
  handle            text not null check (handle = lower(handle)),
  display_handle    text,
  verified_at       timestamptz not null default now(),
  last_rechecked_at timestamptz,
  unique (user_id, platform),            -- one handle per platform per account
  unique (platform, handle)              -- one current owner; moved by claim_handle()
);
create index linked_handles_user_idx on public.linked_handles (user_id);

-- Latest successful verification wins: moves ownership.
create function public.claim_handle(p_user uuid, p_platform text, p_handle text, p_display text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old uuid;
begin
  select user_id into v_old from public.linked_handles
   where platform = p_platform and handle = p_handle;
  if v_old is not null and v_old <> p_user then
    delete from public.user_problem_stats where user_id = v_old and platform = p_platform;
  end if;
  delete from public.linked_handles
   where user_id = p_user and platform = p_platform and handle <> p_handle;
  insert into public.linked_handles (user_id, platform, handle, display_handle)
  values (p_user, p_platform, p_handle, p_display)
  on conflict (platform, handle) do update
    set user_id = excluded.user_id, display_handle = excluded.display_handle,
        verified_at = now();
end $$;
revoke execute on function public.claim_handle(uuid, text, text, text) from public, anon, authenticated;
grant  execute on function public.claim_handle(uuid, text, text, text) to service_role;

alter table public.linked_handles enable row level security;
grant select on public.linked_handles to authenticated;
create policy linked_handles_select on public.linked_handles for select to authenticated
  using (user_id = (select auth.uid()));
-- insert/update/delete: server only (verify and unlink endpoints).

create table public.handle_challenges (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  platform      text not null,
  handle        text not null check (handle = lower(handle)),
  code          text not null,
  expires_at    timestamptz not null,
  attempts      smallint not null default 0,
  blocked_until timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, platform)
);
-- Server upserts ON CONFLICT (user_id, platform) updating handle, code,
-- expires_at, created_at but NOT attempts / blocked_until.
alter table public.handle_challenges enable row level security;   -- server only

-- Per-problem notes/status (analyzer side)
create table public.problem_notes (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  problem_id text not null,                          -- canonical_id
  status     text check (status in ('todo','done','skipped')),
  note       text check (char_length(note) <= 4000),
  primary key (user_id, problem_id)
);

-- Compact history for LINKED users (written by the server after each refresh)
create table public.user_problem_stats (
  user_id          uuid not null references public.profiles(id) on delete cascade,
  platform         text not null,
  problem_id       text not null,                    -- canonical_id
  first_attempt_at timestamptz,
  first_ac_at      timestamptz,
  attempts         int  not null default 0,
  fail_counts      jsonb not null default '{}',      -- verdict -> count before first AC
  first_ac_mode    text check (first_ac_mode in ('C','O','V','P')),
  first_ac_seconds int,                              -- relativeTimeSeconds if mode C/O/V
  updated_at       timestamptz not null default now(),
  primary key (user_id, platform, problem_id)
);
alter table public.user_problem_stats enable row level security;
grant select on public.user_problem_stats to authenticated;
create policy ups_select on public.user_problem_stats for select to authenticated
  using (user_id = (select auth.uid()));
-- writes: server only.

-- Saved analyzer filter presets
create table public.filter_presets (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name    text not null check (char_length(name) between 1 and 60),
  filters jsonb not null check (jsonb_typeof(filters) = 'object'
                                and octet_length(filters::text) <= 8000),
  unique (user_id, name)
);

-- Per-user row caps (one abuser cannot fill a 500 MB database)
create function public.enforce_row_cap() returns trigger language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from %I.%I where user_id = $1', tg_table_schema, tg_table_name)
    into n using new.user_id;
  if n >= tg_argv[0]::bigint then
    raise exception 'row limit reached for %', tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger problem_notes_cap  before insert on public.problem_notes
  for each row execute function public.enforce_row_cap(5000);
create trigger filter_presets_cap before insert on public.filter_presets
  for each row execute function public.enforce_row_cap(30);

do $$
declare t text;
begin
  foreach t in array array['problem_notes','filter_presets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t||'_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t||'_delete', t);
  end loop;
end $$;
