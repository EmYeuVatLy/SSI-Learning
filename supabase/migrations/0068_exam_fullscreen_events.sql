CREATE TABLE public.quiz_fullscreen_events (
  attempt_id uuid NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 4),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (attempt_id, event_id),
  UNIQUE (attempt_id, ordinal)
);
ALTER TABLE public.quiz_fullscreen_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_fullscreen_events FROM public, anon, authenticated;

-- Serialize exit events with answer saves and submission on the attempt row.
CREATE FUNCTION public.rpc_record_quiz_fullscreen_exit(p_attempt uuid, p_event uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  attempt public.quiz_attempts;
  course uuid;
  exit_count integer;
BEGIN
  IF p_event IS NULL OR NOT public.app_has_live_session() OR NOT public.app_is_active_user()
      OR public.app_current_role() <> 'learner' THEN
    RAISE EXCEPTION 'Không có quyền ghi nhận lượt thi';
  END IF;
  SELECT a.* INTO attempt FROM public.quiz_attempts a
    WHERE a.id = p_attempt AND a.learner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lượt thi của bạn'; END IF;
  SELECT q.course_id INTO course FROM public.quizzes q WHERE q.id = attempt.quiz_id;
  IF NOT public.app_can_participate_course(course) THEN RAISE EXCEPTION 'Không còn quyền làm bài'; END IF;
  SELECT count(*) INTO exit_count FROM public.quiz_fullscreen_events e WHERE e.attempt_id = p_attempt;
  IF attempt.status = 'Đang làm' AND NOT EXISTS (
    SELECT 1 FROM public.quiz_fullscreen_events e WHERE e.attempt_id = p_attempt AND e.event_id = p_event
  ) THEN
    IF now() >= attempt.expires_at THEN
      attempt := public.rpc_submit_quiz_attempt(p_attempt, true);
    ELSIF exit_count < 4 THEN
      exit_count := exit_count + 1;
      INSERT INTO public.quiz_fullscreen_events(attempt_id, event_id, ordinal)
        VALUES(p_attempt, p_event, exit_count);
      IF exit_count = 4 THEN
        attempt := public.rpc_submit_quiz_attempt(p_attempt, false);
        INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, after_data, reason)
          VALUES(auth.uid(), 'QUIZ_FULLSCREEN_REVIEW', 'quiz_attempt', p_attempt::text,
            jsonb_build_object('exit_count', exit_count), 'Bài được chốt sau lần thoát toàn màn hình thứ tư. Cần xem xét.');
      END IF;
    END IF;
  END IF;
  RETURN jsonb_build_object('exitCount', exit_count, 'needsReview', exit_count = 4,
    'status', attempt.status, 'submittedAt', attempt.submitted_at);
END $$;

CREATE FUNCTION public.rpc_visible_quiz_fullscreen_states()
RETURNS TABLE(attempt_id uuid, exit_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.attempt_id, count(*)::integer
  FROM public.quiz_fullscreen_events e
  JOIN public.quiz_attempts a ON a.id = e.attempt_id
  JOIN public.quizzes q ON q.id = a.quiz_id
  WHERE public.app_has_live_session() AND public.app_is_active_user()
    AND ((a.learner_id = auth.uid() AND public.app_can_access_course(q.course_id))
      OR public.app_can_review_course(q.course_id))
  GROUP BY e.attempt_id
$$;
REVOKE ALL ON FUNCTION public.rpc_record_quiz_fullscreen_exit(uuid,uuid), public.rpc_visible_quiz_fullscreen_states() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rpc_record_quiz_fullscreen_exit(uuid,uuid), public.rpc_visible_quiz_fullscreen_states() TO authenticated;

CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.quiz_fullscreen_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

DO $$
DECLARE definition text := pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
BEGIN
  definition := replace(definition, 'RETURN result||jsonb_build_object(',
    'RETURN result||jsonb_build_object(''quizFullscreenStates'',coalesce((SELECT jsonb_agg(s) FROM public.rpc_visible_quiz_fullscreen_states() s),''[]''::jsonb),');
  IF strpos(definition, 'rpc_visible_quiz_fullscreen_states()') = 0 THEN
    RAISE EXCEPTION 'Unexpected workspace definition';
  END IF;
  EXECUTE definition;
END $$;
