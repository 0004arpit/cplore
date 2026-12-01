-- supabase/migrations/0012_problem_notes_id_length.sql
-- Bound problem_notes.problem_id so direct PostgREST writes
-- (which bypass the API's zod validation) cannot store arbitrarily large keys.
-- NOT VALID: enforced for every new insert/update; existing rows are not re-checked,
-- so the migration cannot fail on legacy data. Run
--   alter table public.problem_notes validate constraint problem_notes_problem_id_len;
-- later once existing rows are confirmed compliant.
-- Length-only (no 'cf:' pattern) to keep the schema platform-neutral.
alter table public.problem_notes
  add constraint problem_notes_problem_id_len
  check (char_length(problem_id) between 1 and 64) not valid;
