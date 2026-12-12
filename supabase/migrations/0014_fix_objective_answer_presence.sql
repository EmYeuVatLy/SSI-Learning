-- PostgreSQL composite IS NOT NULL is false when any field is NULL. A saved
-- answer legitimately has NULL awarded_points before server grading.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.internal_submit_quiz_attempt(uuid,boolean)'::regprocedure) INTO definition;
 definition:=replace(definition,'v_ans IS NOT NULL AND v_key IS NOT NULL','v_ans.id IS NOT NULL AND v_key IS NOT NULL');
 EXECUTE definition;
END $$;
