-- Migration: service_role table grants
-- Fixes spec gap where service_role was not granted table privileges in public schema.
grant all on public.contests, public.problems, public.handle_cache, public.sync_state to service_role;
