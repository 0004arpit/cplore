-- supabase/migrations/0011_sql_hardening.sql
-- Pre-launch polish: SQL defense-in-depth hardening

-- 1. Hardened swap_item: timezone-aware today-only check on daily_sets
create or replace function public.swap_item(p_item bigint, p_user uuid, p_new_problem text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_set bigint;
  v_sheet bigint;
  v_old text;
  v_set_date date;
  v_tz text;
begin
  select set_id, sheet_id, canonical_id into v_set, v_sheet, v_old
    from public.daily_set_items
   where id = p_item and user_id = p_user and solved_at is null
   for update;
  if not found then raise exception 'item not swappable'; end if;

  select set_date, tz into v_set_date, v_tz
    from public.daily_sets
   where id = v_set;
  if not found then raise exception 'item not swappable'; end if;

  if v_set_date <> (now() at time zone v_tz)::date then
    raise exception 'swap only allowed on today''s set';
  end if;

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

-- 2. Hardened claim_handle: FOR UPDATE lock on initial select to close concurrent-claim race
create or replace function public.claim_handle(p_user uuid, p_platform text, p_handle text, p_display text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old uuid;
begin
  select user_id into v_old from public.linked_handles
   where platform = p_platform and handle = p_handle
   for update;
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
