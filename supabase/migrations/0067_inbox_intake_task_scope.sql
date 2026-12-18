
-- Intake-level tasks may have no course. Preserve the same reviewer scope.
DO $$
DECLARE d text:=pg_get_functiondef('public.rpc_set_inbox(text,uuid,text)'::regprocedure);
BEGIN
 d:=replace(d,
 'WHEN ''mentoring_task'' THEN SELECT course_id INTO course FROM public.mentoring_tasks WHERE id=p_id FOR UPDATE;',
 'WHEN ''mentoring_task'' THEN
  SELECT course_id INTO course FROM public.mentoring_tasks WHERE id=p_id FOR UPDATE;
  IF course IS NULL THEN
   SELECT public.training_visible(intake_id,NULL) AND (public.app_is_admin() OR public.app_is_assigned_mentor(intake_id))
   INTO allowed FROM public.mentoring_tasks WHERE id=p_id;
  END IF;');
 d:=replace(d,'IF p_kind<>''notification'' THEN allowed:=public.app_can_review_course(course); END IF;',
 'IF course IS NOT NULL THEN allowed:=public.app_can_review_course(course); END IF;');
 IF d NOT LIKE '%app_is_assigned_mentor%' THEN RAISE EXCEPTION 'Unexpected inbox scope function'; END IF;
 EXECUTE d;
END $$;
