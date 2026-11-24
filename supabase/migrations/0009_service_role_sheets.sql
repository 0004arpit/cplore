-- Forward migration 0009: Explicit service_role grants on sheets tables and sequences hardening
-- Grants required because 0001 revoked default privileges from public schema.

grant all on table
  public.sheets,
  public.sheet_swapped,
  public.daily_sets,
  public.daily_set_items
to service_role;

grant all on all sequences in schema public to service_role;

