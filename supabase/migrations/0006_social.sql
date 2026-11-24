-- supabase/migrations/0006_social.sql
-- Phase 8: Opt-in friends, server-verified leaderboards, streak badges

alter table public.profiles add column is_public boolean not null default false;
grant update (is_public) on public.profiles to authenticated;

create table public.friendships (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  friend_id  uuid not null references public.profiles(id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
create index friendships_friend_idx on public.friendships (friend_id);

create table public.badges (
  user_id   uuid not null references public.profiles(id) on delete cascade,
  kind      text not null,                          -- 'streak_7', 'streak_30', 'streak_100', 'streak_365'
  earned_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- RLS: friendships and badges are select-only for involved users; writes are server-only.
alter table public.friendships enable row level security;
grant select on public.friendships to authenticated;
create policy friendships_select on public.friendships for select to authenticated
  using (user_id = (select auth.uid()) or friend_id = (select auth.uid()));

alter table public.badges enable row level security;
grant select on public.badges to authenticated;
create policy badges_select on public.badges for select to authenticated
  using (user_id = (select auth.uid()));

-- Security definer aggregate leaderboard function:
-- Returns only aggregates of server-verified solves (daily_set_items + user_problem_stats)
-- for the calling user and accepted friends who have opted in (is_public = true).
create or replace function public.get_friends_leaderboard(p_user uuid)
returns table (
  user_id uuid,
  handle text,
  display_name text,
  is_public boolean,
  weekly_solves bigint,
  all_time_solves bigint
)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with eligible_users as (
    -- The calling user is always included on their own leaderboard view
    select p.id as uid, p.display_name, p.is_public
    from public.profiles p
    where p.id = p_user
    union
    -- Accepted friends who have is_public = true
    select p.id as uid, p.display_name, p.is_public
    from public.friendships f
    join public.profiles p
      on p.id = (case when f.user_id = p_user then f.friend_id else f.user_id end)
    where (f.user_id = p_user or f.friend_id = p_user)
      and f.status = 'accepted'
      and p.is_public = true
  ),
  user_handles as (
    select distinct on (lh.user_id) lh.user_id, coalesce(lh.display_handle, lh.handle) as handle
    from public.linked_handles lh
    where lh.platform = 'codeforces'
    order by lh.user_id, lh.verified_at desc
  ),
  combined_solves as (
    select dsi.user_id, dsi.problem_id, dsi.solved_at as solved_time
    from public.daily_set_items dsi
    join eligible_users eu on eu.uid = dsi.user_id
    where dsi.solved_at is not null
    union
    select ups.user_id, ups.problem_id, ups.first_ac_at as solved_time
    from public.user_problem_stats ups
    join eligible_users eu on eu.uid = ups.user_id
    where ups.first_ac_at is not null
  ),
  solves_agg as (
    select
      cs.user_id,
      count(distinct cs.problem_id) filter (where cs.solved_time >= (now() - interval '7 days')) as weekly_solves,
      count(distinct cs.problem_id) as all_time_solves
    from combined_solves cs
    group by cs.user_id
  )
  select
    eu.uid as user_id,
    uh.handle,
    eu.display_name,
    eu.is_public,
    coalesce(sa.weekly_solves, 0)::bigint as weekly_solves,
    coalesce(sa.all_time_solves, 0)::bigint as all_time_solves
  from eligible_users eu
  left join user_handles uh on uh.user_id = eu.uid
  left join solves_agg sa on sa.user_id = eu.uid;
end $$;

revoke execute on function public.get_friends_leaderboard(uuid) from public, anon, authenticated;
grant execute on function public.get_friends_leaderboard(uuid) to service_role;
