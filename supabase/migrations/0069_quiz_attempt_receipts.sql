CREATE FUNCTION public.rpc_my_quiz_reviewable_attempts()
RETURNS TABLE(attempt_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id
  FROM public.quiz_attempts a
  JOIN public.quizzes q ON q.id = a.quiz_id
  WHERE public.app_has_live_session() AND public.app_is_active_user()
    AND public.app_current_role() = 'learner' AND a.learner_id = auth.uid()
    AND public.app_can_access_course(q.course_id)
    AND a.status <> 'Đang làm' AND a.submitted_at IS NOT NULL AND a.total_score IS NOT NULL
    AND NOT q.is_hidden_score AND q.allow_review_answers AND a.attempt_number = ANY(q.review_attempts)
    AND NOT EXISTS (
      SELECT 1 FROM public.quiz_attempts running
      WHERE running.quiz_id = a.quiz_id AND running.learner_id = a.learner_id
        AND running.status = 'Đang làm'
    )
$$;

CREATE OR REPLACE FUNCTION public.rpc_my_quiz_reviews()
RETURNS TABLE(attempt_id uuid, question_id uuid, solution jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT review.attempt_id, k.question_id, k.correct_indices
  FROM public.rpc_my_quiz_reviewable_attempts() review
  JOIN public.quiz_attempts a ON a.id = review.attempt_id
  JOIN public.quiz_questions q ON q.quiz_id = a.quiz_id AND q.question_type <> 'essay'
  JOIN public.quiz_answer_keys k ON k.question_id = q.id
$$;

CREATE OR REPLACE FUNCTION public.rpc_read_quiz_answers()
RETURNS SETOF public.quiz_answers
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT x.*
  FROM public.quiz_answers x
  JOIN public.quiz_attempts a ON a.id = x.attempt_id
  JOIN public.quizzes q ON q.id = a.quiz_id
  WHERE public.app_has_live_session() AND public.app_is_active_user()
    AND (
      (public.app_current_role() IN ('admin', 'mentor') AND public.app_can_review_course(q.course_id))
      OR (a.learner_id = auth.uid() AND (
        (a.status = 'Đang làm' AND public.app_can_participate_course(q.course_id))
        OR a.id IN (SELECT review.attempt_id FROM public.rpc_my_quiz_reviewable_attempts() review)
      ))
    )
$$;

CREATE FUNCTION public.rpc_set_quiz_review_policy(p_quiz uuid, p_attempts integer[])
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  quiz public.quizzes;
  selected_attempts integer[];
BEGIN
  IF NOT public.app_has_live_session() OR NOT public.app_is_active_user()
     OR public.app_current_role() NOT IN ('admin', 'mentor') THEN
    RETURN false;
  END IF;
  SELECT q.* INTO quiz FROM public.quizzes q WHERE q.id = p_quiz FOR UPDATE;
  IF NOT FOUND OR NOT public.app_can_review_course(quiz.course_id) THEN RETURN false; END IF;
  IF p_attempts IS NULL OR cardinality(p_attempts) > 10 OR array_position(p_attempts, NULL) IS NOT NULL
     OR EXISTS (SELECT 1 FROM unnest(p_attempts) n WHERE n < 1 OR n > quiz.max_attempts) THEN
    RAISE EXCEPTION 'Lượt xem lại nằm ngoài số lượt làm bài';
  END IF;
  IF quiz.is_hidden_score AND cardinality(p_attempts) > 0 THEN
    RAISE EXCEPTION 'Bài kiểm tra đang ẩn điểm';
  END IF;
  SELECT ARRAY(SELECT DISTINCT n FROM unnest(p_attempts) n ORDER BY n) INTO selected_attempts;
  IF quiz.review_attempts IS NOT DISTINCT FROM selected_attempts
     AND quiz.allow_review_answers = (cardinality(selected_attempts) > 0) THEN RETURN true; END IF;
  UPDATE public.quizzes
     SET review_attempts = selected_attempts, allow_review_answers = cardinality(selected_attempts) > 0
     WHERE id = p_quiz;
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, before_data, after_data, reason)
    VALUES(auth.uid(), 'SET_QUIZ_REVIEW_POLICY', 'quiz', p_quiz::text,
           jsonb_build_object('attempts', quiz.review_attempts),
           jsonb_build_object('attempts', selected_attempts), 'Cập nhật các lượt học viên được xem lại');
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.rpc_my_quiz_reviewable_attempts(), public.rpc_set_quiz_review_policy(uuid, integer[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rpc_my_quiz_reviewable_attempts(), public.rpc_set_quiz_review_policy(uuid, integer[]) TO authenticated;

DO $$
DECLARE definition text := pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
BEGIN
  IF strpos(definition, '(''quizReviews'',') = 0 THEN RAISE EXCEPTION 'Unexpected workspace definition'; END IF;
  EXECUTE replace(definition, '(''quizReviews'',',
    '(''quizReviewableAttempts'',''SELECT * FROM public.rpc_my_quiz_reviewable_attempts()''), (''quizReviews'',');
END $$;
