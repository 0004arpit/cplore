-- supabase/migrations/0010_service_role_social.sql
-- Forward migration 0010: Explicit service_role grants on social tables hardening
-- Grants required because 0001 revoked default privileges from public schema.

grant all on table
  public.friendships,
  public.badges
to service_role;

grant all on all sequences in schema public to service_role;
