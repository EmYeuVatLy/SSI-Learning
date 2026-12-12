CREATE FUNCTION public.app_lock_own_quiz_attempt(p_id uuid)
RETURNS TABLE(id uuid,quiz_id uuid,learner_id uuid,status text,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 RETURN QUERY SELECT a.id,a.quiz_id,a.learner_id,a.status,a.expires_at FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id
 WHERE a.id=p_id AND a.learner_id=auth.uid() AND app_can_access_course(q.course_id) FOR UPDATE OF a;
END $$;
REVOKE ALL ON FUNCTION public.app_lock_own_quiz_attempt(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_lock_own_quiz_attempt(uuid) TO authenticated;
DO $$ DECLARE definition text; f record; BEGIN
 SELECT pg_get_functiondef('public.guard_business_write()'::regprocedure) INTO definition;
 definition:=replace(definition,'SELECT * INTO attempt FROM quiz_attempts WHERE id=NEW.attempt_id FOR UPDATE;',
 'SELECT id,quiz_id,learner_id,status,expires_at INTO attempt.id,attempt.quiz_id,attempt.learner_id,attempt.status,attempt.expires_at FROM app_lock_own_quiz_attempt(NEW.attempt_id);');
 EXECUTE definition;
 -- NULL is not a valid expected revision. IS DISTINCT FROM also rejects NULL.
 FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN('internal_verify_attendance','rpc_archive_attendance','rpc_correct_attendance','rpc_transition_journal') LOOP
   SELECT pg_get_functiondef(f.oid) INTO definition;
   definition:=replace(definition,'<> p_expected_revision','IS DISTINCT FROM p_expected_revision');
   definition:=replace(definition,'<>p_expected_revision',' IS DISTINCT FROM p_expected_revision');
   EXECUTE definition;
 END LOOP;
 SELECT pg_get_functiondef('public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'v_new_rev := v_journal.revision + 1;',
 'IF v_journal.learner_id=v_actor AND NOT app_can_access_course(v_journal.course_id) THEN RAISE EXCEPTION ''Quyền học đã bị đình chỉ''; END IF; v_new_rev := v_journal.revision + 1;');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_correct_attendance(uuid,integer,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF p_clock_in!~','IF p_clock_in IS NULL OR p_clock_in!~');EXECUTE definition;
END $$;
