-- supabase/migrations/0008_service_role_accounts_alerts.sql
-- Fixes permission gap where service_role was not granted table privileges
-- on tables created in 0003_accounts.sql and 0004_alerts.sql.
-- Also enforces explicit revocation on handle_new_user().

grant all on public.profiles to service_role;
grant all on public.linked_handles to service_role;
grant all on public.handle_challenges to service_role;
grant all on public.user_problem_stats to service_role;
grant all on public.problem_notes to service_role;
grant all on public.filter_presets to service_role;
grant all on public.telegram_links to service_role;
grant all on public.telegram_link_tokens to service_role;
grant all on public.notifications_sent to service_role;

grant all on all sequences in schema public to service_role;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
