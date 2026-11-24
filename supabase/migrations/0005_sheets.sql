
create table public.sheets (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles(id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 80),
  filters          jsonb not null
                     check (jsonb_typeof(filters) = 'object'
                            and octet_length(filters::text) <= 8000),
  filters_version  smallint not null default 1,
  problems_per_day smallint not null default 10 check (problems_per_day between 1 and 30),
  paused           boolean not null default false,
  archived         boolean not null default false,
  created_at       timestamptz not null default now()
);
create index sheets_user_idx on public.sheets (user_id);
-- swaps per day is a constant (2) in code + a CHECK on daily_sets; not user-editable.

create table public.sheet_swapped (
  sheet_id     bigint not null references public.sheets(id) on delete cascade,
  canonical_id text   not null,
  primary key (sheet_id, canonical_id)
);
alter table public.sheet_swapped enable row level security;          -- server only

create table public.daily_sets (
  id              bigint generated always as identity primary key,
  sheet_id        bigint not null references public.sheets(id) on delete cascade,
  user_id         uuid   not null references public.profiles(id) on delete cascade,
  set_date        date   not null,                    -- local date at generation
  tz              text   not null,                    -- timezone used for set_date and the deadline
  seed            text   not null,
  swaps_used      smallint not null default 0 check (swaps_used between 0 and 2),
  loosened        jsonb  not null default '[]',       -- steps from the ladder (3.4)
  short_by        smallint not null default 0 check (short_by >= 0),
  last_checked_at timestamptz,                        -- verify cooldown
  created_at      timestamptz not null default now(),
  unique (sheet_id, set_date)
);
create index daily_sets_user_date_idx on public.daily_sets (user_id, set_date desc);

create table public.daily_set_items (
  id           bigint generated always as identity primary key,
  set_id       bigint not null references public.daily_sets(id) on delete cascade,
  sheet_id     bigint not null references public.sheets(id) on delete cascade,
  user_id      uuid   not null references public.profiles(id) on delete cascade,
  position     smallint not null,
  problem_id   text   not null references public.problems(id),
  canonical_id text   not null,
  solved_at    timestamptz,                           -- set ONLY by the server
  note         text check (char_length(note) <= 2000),
  unique (set_id, position),
  unique (sheet_id, canonical_id)                     -- no repeats within a sheet
);
create index daily_set_items_user_idx on public.daily_set_items (user_id);

alter table public.sheets          enable row level security;
alter table public.daily_sets      enable row level security;
alter table public.daily_set_items enable row level security;

-- sheets: owner CRUD, but only on the user-editable columns
grant select, delete on public.sheets to authenticated;
grant insert (user_id, name, filters, filters_version, problems_per_day, paused, archived)
  on public.sheets to authenticated;
grant update (name, filters, filters_version, problems_per_day, paused, archived)
  on public.sheets to authenticated;
create policy sheets_select on public.sheets for select to authenticated using (user_id = (select auth.uid()));
create policy sheets_insert on public.sheets for insert to authenticated with check (user_id = (select auth.uid()));
create policy sheets_update on public.sheets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sheets_delete on public.sheets for delete to authenticated using (user_id = (select auth.uid()));
create trigger sheets_cap before insert on public.sheets
  for each row execute function public.enforce_row_cap(10);

-- daily_sets: read-only for the browser. items: read + update of `note` only.
grant select on public.daily_sets to authenticated;
grant select on public.daily_set_items to authenticated;
grant update (note) on public.daily_set_items to authenticated;
create policy daily_sets_select on public.daily_sets for select to authenticated
  using (user_id = (select auth.uid()));
create policy items_select on public.daily_set_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy items_update on public.daily_set_items for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- One transaction: create the set and its items, or do nothing if a set exists.
create function public.create_daily_set(p_sheet bigint, p_user uuid, p_date date, p_tz text,
                                        p_seed text, p_loosened jsonb, p_short_by int,
                                        p_problem_ids text[])
returns bigint language plpgsql security definer set search_path = public as $$
declare v_set bigint;
begin
  if not exists (select 1 from public.sheets where id = p_sheet and user_id = p_user) then
    raise exception 'sheet does not belong to user';
  end if;
  insert into public.daily_sets (sheet_id, user_id, set_date, tz, seed, loosened, short_by)
  values (p_sheet, p_user, p_date, p_tz, p_seed, p_loosened, p_short_by)
  on conflict (sheet_id, set_date) do nothing
  returning id into v_set;
  if v_set is null then return null; end if;     -- another tab won the race
  insert into public.daily_set_items (set_id, sheet_id, user_id, position, problem_id, canonical_id)
  select v_set, p_sheet, p_user, t.ord::smallint, pr.id, pr.canonical_id
    from unnest(p_problem_ids) with ordinality as t(pid, ord)
    join public.problems pr on pr.id = t.pid;
  return v_set;
end $$;
revoke execute on function public.create_daily_set(bigint, uuid, date, text, text, jsonb, int, text[])
  from public, anon, authenticated;
grant  execute on function public.create_daily_set(bigint, uuid, date, text, text, jsonb, int, text[])
  to service_role;

-- One transaction: swap an unsolved item. The CHECK on swaps_used enforces max 2.
create function public.swap_item(p_item bigint, p_user uuid, p_new_problem text)
returns void language plpgsql security definer set search_path = public as $$
declare v_set bigint; v_sheet bigint; v_old text;
begin
  select set_id, sheet_id, canonical_id into v_set, v_sheet, v_old
    from public.daily_set_items
   where id = p_item and user_id = p_user and solved_at is null
   for update;
  if not found then raise exception 'item not swappable'; end if;
  update public.daily_sets set swaps_used = swaps_used + 1 where id = v_set;   -- may raise (limit 2)
  insert into public.sheet_swapped (sheet_id, canonical_id) values (v_sheet, v_old)
    on conflict do nothing;
  update public.daily_set_items
     set problem_id = p_new_problem,
         canonical_id = (select canonical_id from public.problems where id = p_new_problem),
         note = null
   where id = p_item;
end $$;
revoke execute on function public.swap_item(bigint, uuid, text) from public, anon, authenticated;
grant  execute on function public.swap_item(bigint, uuid, text) to service_role;
