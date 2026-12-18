-- A previous day's missing checkout stays in history and does not block a new day.
-- The existing same-day idempotency, work schedule, account and date guards remain.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.rpc_clock_in()'::regprocedure);
  previous_shift_guard text := $guard$ IF EXISTS(SELECT 1 FROM attendance_records WHERE user_id=auth.uid() AND NOT archived AND self_clock_out IS NULL) THEN RAISE EXCEPTION 'Ca trước chưa kết thúc; cần quản trị đối soát trước khi mở ca mới'; END IF;$guard$;
BEGIN
  IF strpos(definition, previous_shift_guard) = 0 THEN
    RAISE EXCEPTION 'Unexpected clock-in function definition';
  END IF;
  EXECUTE replace(definition, previous_shift_guard, '');
END $migration$;
