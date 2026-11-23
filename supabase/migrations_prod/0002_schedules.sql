-- supabase/migrations/0002_schedules.sql   (run on PROD only; see 10.5)
-- One-time, NOT in git, from the SQL editor:
--   select vault.create_secret('<long random string>', 'cron_secret');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net  with schema extensions;

select cron.schedule('tick-15min', '*/15 * * * *', $$
  select net.http_post(
    url     := 'https://cplore.vercel.app/api/cron/tick',
    headers := jsonb_build_object(
                 'Content-Type',  'application/json',
                 'Authorization', 'Bearer ' || (select decrypted_secret
                                                  from vault.decrypted_secrets
                                                 where name = 'cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000);
$$);

select cron.schedule('sync-problems-nightly', '0 22 * * *', $$   -- 03:30 IST
  select net.http_post(
    url     := 'https://cplore.vercel.app/api/cron/sync-problems',
    headers := jsonb_build_object(
                 'Content-Type',  'application/json',
                 'Authorization', 'Bearer ' || (select decrypted_secret
                                                  from vault.decrypted_secrets
                                                 where name = 'cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000);
$$);

select cron.schedule('cleanup-handle-cache', '15 21 * * *', $$
  delete from public.handle_cache where fetched_at < now() - interval '14 days';
  delete from public.handle_cache
   where (platform, handle) in (select platform, handle from public.handle_cache
                                 order by fetched_at desc offset 2000);
$$);
-- Expired handle_challenges / telegram_link_tokens / old notifications_sent rows
-- are cleaned by the tick route (housekeeping step).

