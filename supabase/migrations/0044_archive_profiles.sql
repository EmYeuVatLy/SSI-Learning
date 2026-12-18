-- Keep historical records and identity references while removing archived
-- accounts from day-to-day administration.
ALTER TABLE public.profiles ADD COLUMN archived_at timestamptz;
CREATE INDEX profiles_active_directory_idx ON public.profiles(role, account_status) WHERE archived_at IS NULL;
