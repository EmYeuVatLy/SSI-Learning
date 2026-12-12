ALTER TABLE public.quizzes ADD COLUMN opens_at timestamptz;
ALTER TABLE public.quizzes ADD CONSTRAINT quiz_window_order CHECK(opens_at IS NULL OR due_at IS NULL OR opens_at<due_at);

DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.guard_business_write()'::regprocedure) INTO definition;
 definition:=replace(definition,'IF quiz.due_at IS NOT NULL AND now()>=quiz.due_at',
  'IF quiz.opens_at IS NOT NULL AND now()<quiz.opens_at THEN RAISE EXCEPTION ''Chưa đến thời gian mở kỳ kiểm tra''; END IF; IF quiz.due_at IS NOT NULL AND now()>=quiz.due_at');
 -- Keep direct PostgREST submissions subject to the same content requirement.
 definition:=replace(definition,'IF NEW.status=''Đã nộp'' AND NOT assignment.allow_late',
  'IF NEW.status=''Đã nộp'' AND (btrim(NEW.latest_text)='''' OR jsonb_array_length(NEW.latest_attachments)=0) THEN RAISE EXCEPTION ''Bài nộp cần cả nội dung và tệp đính kèm''; END IF; IF NEW.status=''Đã nộp'' AND NOT assignment.allow_late');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_save_submission(uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF mode=''submit'' AND btrim(coalesce(p_input->>''text'',''''))='''' AND jsonb_array_length(files)=0',
  'IF mode=''submit'' AND (btrim(coalesce(p_input->>''text'',''''))='''' OR jsonb_array_length(files)=0)');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_create_quiz(uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'duration_minutes,max_attempts', 'opens_at,duration_minutes,max_attempts');
 definition:=replace(definition,'(p_input->>''durationMinutes'')::integer', 'nullif(p_input->>''opensAt'','''')::timestamptz,(p_input->>''durationMinutes'')::integer');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_clone_intake(uuid,text,text,date,date)'::regprocedure) INTO definition;
 definition:=replace(definition,'due_at,duration_minutes,max_attempts','due_at,opens_at,duration_minutes,max_attempts');
 definition:=replace(definition,'old_quiz.duration_minutes,old_quiz.max_attempts', 'old_quiz.opens_at+shift_days*interval ''1 day'',old_quiz.duration_minutes,old_quiz.max_attempts');
 EXECUTE definition;
END $$;

CREATE TABLE public.calendar_holidays(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 2 AND 160),
 starts_on date NOT NULL,
 ends_on date NOT NULL,
 note text NOT NULL DEFAULT '',
 created_by uuid NOT NULL REFERENCES profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_on>=starts_on AND ends_on-starts_on<=365)
);
ALTER TABLE public.calendar_holidays ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.calendar_holidays TO authenticated;
GRANT ALL ON public.calendar_holidays TO service_role;
CREATE POLICY holiday_read ON public.calendar_holidays FOR SELECT USING(app_is_active_user());
CREATE POLICY holiday_insert ON public.calendar_holidays FOR INSERT WITH CHECK(app_is_admin() AND app_is_active_user() AND created_by=auth.uid());
CREATE POLICY holiday_update ON public.calendar_holidays FOR UPDATE USING(app_is_admin() AND app_is_active_user()) WITH CHECK(app_is_admin() AND app_is_active_user());
CREATE POLICY holiday_delete ON public.calendar_holidays FOR DELETE USING(app_is_admin() AND app_is_active_user());
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'(''courses'',''SELECT * FROM public.courses ORDER BY id''),',
  '(''courses'',''SELECT * FROM public.courses ORDER BY id''),(''calendarHolidays'',''SELECT * FROM public.calendar_holidays ORDER BY starts_on,id''),');
 EXECUTE definition;
END $$;
