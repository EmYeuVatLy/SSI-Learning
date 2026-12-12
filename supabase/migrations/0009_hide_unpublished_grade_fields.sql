CREATE FUNCTION public.rpc_read_submissions() RETURNS SETOF public.assignment_submissions LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.assignment_submissions; a public.assignments; BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT s.* FROM assignment_submissions s JOIN assignments x ON x.id=s.assignment_id
 WHERE s.learner_id=auth.uid() OR app_can_review_course(x.course_id) LOOP
   SELECT * INTO a FROM assignments WHERE id=r.assignment_id;
   IF NOT app_can_review_course(a.course_id) AND a.is_hidden_score THEN r.score:=NULL; r.feedback:=''; r.graded_by:=NULL; r.graded_at:=NULL; END IF;
   RETURN NEXT r;
 END LOOP;
END $$;
CREATE FUNCTION public.rpc_read_quiz_attempts() RETURNS SETOF public.quiz_attempts LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.quiz_attempts; q public.quizzes; BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT a.* FROM quiz_attempts a JOIN quizzes x ON x.id=a.quiz_id WHERE a.learner_id=auth.uid() OR app_can_review_course(x.course_id) LOOP
   SELECT * INTO q FROM quizzes WHERE id=r.quiz_id;
   IF NOT app_can_review_course(q.course_id) AND q.is_hidden_score THEN r.total_score:=NULL;r.objective_score:=NULL;r.essay_score:=NULL;r.feedback:=''; END IF;
   RETURN NEXT r;
 END LOOP;
END $$;
CREATE FUNCTION public.rpc_read_quiz_answers() RETURNS SETOF public.quiz_answers LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.quiz_answers; q public.quizzes; a public.quiz_attempts; BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT x.* FROM quiz_answers x JOIN quiz_attempts t ON t.id=x.attempt_id JOIN quizzes z ON z.id=t.quiz_id WHERE t.learner_id=auth.uid() OR app_can_review_course(z.course_id) LOOP
   SELECT * INTO a FROM quiz_attempts WHERE id=r.attempt_id;
   SELECT * INTO q FROM quizzes WHERE id=a.quiz_id;
   IF NOT app_can_review_course(q.course_id) AND (q.is_hidden_score OR NOT q.allow_review_answers OR a.status='Đang làm') THEN r.awarded_points:=NULL;r.grader_feedback:=''; END IF;
   RETURN NEXT r;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.rpc_read_submissions(),public.rpc_read_quiz_attempts(),public.rpc_read_quiz_answers() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_read_submissions(),public.rpc_read_quiz_attempts(),public.rpc_read_quiz_answers() TO authenticated,service_role;
-- Allow mutation predicates and safe RETURNING columns, never raw grade fields.
REVOKE SELECT ON public.assignment_submissions,public.quiz_attempts,public.quiz_answers FROM authenticated;
DO $$ DECLARE t text; cols text; BEGIN
 FOREACH t IN ARRAY ARRAY['assignment_submissions','quiz_attempts','quiz_answers'] LOOP
   SELECT string_agg(quote_ident(column_name),',') INTO cols FROM information_schema.columns
   WHERE table_schema='public' AND table_name=t AND column_name NOT IN('score','feedback','graded_by','graded_at','objective_score','essay_score','total_score','awarded_points','grader_feedback');
   EXECUTE format('GRANT SELECT(%s) ON public.%I TO authenticated',cols,t);
 END LOOP;
END $$;
DROP POLICY sub_revisions_select ON public.assignment_submission_revisions;
CREATE POLICY sub_revisions_select ON public.assignment_submission_revisions FOR SELECT USING(EXISTS(
 SELECT 1 FROM assignments a JOIN assignment_submissions s ON s.assignment_id=a.id WHERE s.id=submission_id AND
 (app_can_review_course(a.course_id) OR (s.learner_id=auth.uid() AND NOT a.is_hidden_score))));
