-- SSI Training Fullstack — Migration 0004: Quiz Auto-Grading RPCs, Journal State Machine & System Settings

-- ============================================================
-- 1. SYSTEM SETTINGS (Configurable branch defaults & OAuth allowlist)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "system_settings_read_active" ON public.system_settings
  FOR SELECT USING (public.app_is_active_user());

CREATE POLICY "system_settings_admin_write" ON public.system_settings
  FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

-- ============================================================
-- 2. TRANSACTIONAL QUIZ SUBMISSION & SERVER GRADING
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_submit_quiz_attempt(
  p_attempt_id UUID,
  p_auto_expired BOOLEAN DEFAULT FALSE
)
RETURNS public.quiz_attempts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_q RECORD;
  v_ans RECORD;
  v_key JSONB;
  v_total_points NUMERIC := 0;
  v_earned_objective NUMERIC := 0;
  v_has_essay BOOLEAN := FALSE;
  v_all_essays_graded BOOLEAN := TRUE;
  v_earned_essay NUMERIC := 0;
  v_final_status TEXT;
  v_normalized_total NUMERIC := NULL;
  v_normalized_obj NUMERIC := NULL;
  v_grade_item_id UUID;
BEGIN
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id = p_attempt_id FOR UPDATE;
  IF v_attempt IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy lượt làm bài kiểm tra.';
  END IF;

  -- Allow learner owner, admin, or background service job (v_uid IS NULL)
  IF v_uid IS NOT NULL AND v_attempt.learner_id <> v_uid AND NOT public.app_is_admin() THEN
    RAISE EXCEPTION 'Không có quyền nộp lượt làm bài này.';
  END IF;

  IF v_attempt.status <> 'Đang làm' THEN
    RETURN v_attempt;
  END IF;

  SELECT * INTO v_quiz FROM public.quizzes WHERE id = v_attempt.quiz_id;

  FOR v_q IN
    SELECT * FROM public.quiz_questions WHERE quiz_id = v_attempt.quiz_id ORDER BY sort_order ASC
  LOOP
    v_total_points := v_total_points + v_q.points;

    SELECT * INTO v_ans FROM public.quiz_answers
    WHERE attempt_id = v_attempt.id AND question_id = v_q.id;

    IF v_q.question_type = 'essay' THEN
      v_has_essay := TRUE;
      IF v_ans IS NULL OR v_ans.awarded_points IS NULL THEN
        v_all_essays_graded := FALSE;
      ELSE
        v_earned_essay := v_earned_essay + v_ans.awarded_points;
      END IF;
    ELSE
      SELECT correct_indices INTO v_key FROM public.quiz_answer_keys WHERE question_id = v_q.id;
      IF v_ans IS NOT NULL AND v_key IS NOT NULL THEN
        -- Compare sorted canonical JSON arrays of indices
        IF (
          SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb)
          FROM jsonb_array_elements(COALESCE(v_ans.selected_indices, '[]'::jsonb)) val
        ) = (
          SELECT COALESCE(jsonb_agg(val ORDER BY val), '[]'::jsonb)
          FROM jsonb_array_elements(COALESCE(v_key, '[]'::jsonb)) val
        ) THEN
          v_earned_objective := v_earned_objective + v_q.points;
          UPDATE public.quiz_answers SET awarded_points = v_q.points WHERE id = v_ans.id;
        ELSE
          UPDATE public.quiz_answers SET awarded_points = 0 WHERE id = v_ans.id;
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF v_total_points > 0 THEN
    v_normalized_obj := ROUND((v_earned_objective / v_total_points) * v_quiz.max_score, 2);
    IF NOT v_has_essay OR v_all_essays_graded THEN
      v_normalized_total := ROUND(((v_earned_objective + v_earned_essay) / v_total_points) * v_quiz.max_score, 2);
    END IF;
  ELSE
    v_normalized_obj := 0;
    v_normalized_total := 0;
  END IF;

  IF p_auto_expired OR timezone('utc', now()) > v_attempt.expires_at THEN
    v_final_status := 'Hết giờ tự chốt';
  ELSE
    v_final_status := 'Đã nộp';
  END IF;

  UPDATE public.quiz_attempts
  SET status = v_final_status,
      submitted_at = COALESCE(submitted_at, timezone('utc', now())),
      objective_score = v_normalized_obj,
      essay_score = CASE WHEN v_has_essay AND v_all_essays_graded THEN v_earned_essay ELSE NULL END,
      total_score = v_normalized_total,
      revision = revision + 1
  WHERE id = v_attempt.id
  RETURNING * INTO v_attempt;

  -- Sync to grades table if grade_item exists and total_score is determined
  SELECT id INTO v_grade_item_id FROM public.grade_items WHERE item_type = 'quiz' AND source_id = v_quiz.id LIMIT 1;
  IF v_grade_item_id IS NOT NULL AND v_normalized_total IS NOT NULL THEN
    INSERT INTO public.grades (grade_item_id, learner_id, score, feedback)
    VALUES (v_grade_item_id, v_attempt.learner_id, v_normalized_total, 'Tự động đồng bộ từ bài kiểm tra')
    ON CONFLICT (grade_item_id, learner_id)
    DO UPDATE SET score = EXCLUDED.score, updated_at = timezone('utc', now());
  END IF;

  RETURN v_attempt;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_finalize_expired_quizzes()
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_row IN
    SELECT id FROM public.quiz_attempts
    WHERE status = 'Đang làm' AND expires_at <= timezone('utc', now())
  LOOP
    PERFORM public.rpc_submit_quiz_attempt(v_row.id, TRUE);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- ============================================================
-- 3. WEEKLY JOURNAL STATE MACHINE & KPI SNAPSHOT FREEZE
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_transition_journal(
  p_journal_id UUID,
  p_expected_revision INTEGER,
  p_next_status TEXT,
  p_reason TEXT DEFAULT '',
  p_work_summary TEXT DEFAULT NULL,
  p_results_summary TEXT DEFAULT NULL,
  p_blockers_summary TEXT DEFAULT NULL,
  p_next_plan TEXT DEFAULT NULL,
  p_evidence_links JSONB DEFAULT NULL,
  p_kpi_metrics JSONB DEFAULT NULL,
  p_kpi_summary JSONB DEFAULT NULL,
  p_overall_percent NUMERIC DEFAULT NULL,
  p_classification TEXT DEFAULT NULL
)
RETURNS public.weekly_journals
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_journal public.weekly_journals;
  v_course_intake UUID;
  v_program_version_id UUID;
  v_is_reviewer BOOLEAN := FALSE;
  v_new_rev INTEGER;
BEGIN
  IF NOT public.app_is_active_user() THEN
    RAISE EXCEPTION 'Tài khoản không hoạt động hoặc đã bị khóa.';
  END IF;

  SELECT * INTO v_journal FROM public.weekly_journals WHERE id = p_journal_id FOR UPDATE;
  IF v_journal IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy nhật ký tuần.';
  END IF;

  IF v_journal.revision <> p_expected_revision THEN
    RAISE EXCEPTION 'CONFLICT_REVISION: Nhật ký đã được cập nhật ở phiên khác. Vui lòng tải lại.';
  END IF;

  SELECT intake_id INTO v_course_intake FROM public.courses WHERE id = v_journal.course_id;
  v_is_reviewer := public.app_is_admin() OR public.app_is_assigned_mentor(v_course_intake);

  -- Learner edits or submits
  IF v_journal.learner_id = v_actor AND p_next_status IN ('Nháp', 'Đã gửi') THEN
    IF v_journal.status NOT IN ('Nháp', 'Yêu cầu sửa', 'Mở lại') THEN
      RAISE EXCEPTION 'Nhật ký ở trạng thái "%" không thể chỉnh sửa hoặc gửi trực tiếp.', v_journal.status;
    END IF;
  ELSIF v_is_reviewer AND p_next_status IN ('Đã duyệt', 'Yêu cầu sửa', 'Mở lại') THEN
    IF v_journal.learner_id = v_actor THEN
      RAISE EXCEPTION 'Không được tự duyệt nhật ký của chính mình.';
    END IF;
    IF p_next_status IN ('Yêu cầu sửa', 'Mở lại') AND length(trim(COALESCE(p_reason, ''))) < 3 THEN
      RAISE EXCEPTION 'Yêu cầu sửa hoặc mở lại nhật ký bắt buộc nhập lý do.';
    END IF;
    IF p_next_status IN ('Đã duyệt', 'Yêu cầu sửa') AND v_journal.status NOT IN ('Đã gửi', 'Chờ duyệt') THEN
      RAISE EXCEPTION 'Chỉ duyệt hoặc yêu cầu sửa khi nhật ký đang ở trạng thái Đã gửi / Chờ duyệt.';
    END IF;
    IF p_next_status = 'Mở lại' AND v_journal.status <> 'Đã duyệt' THEN
      RAISE EXCEPTION 'Chỉ mở lại được nhật ký đã duyệt.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Không có quyền thực hiện chuyển trạng thái nhật ký sang "%".', p_next_status;
  END IF;

  v_new_rev := v_journal.revision + 1;

  UPDATE public.weekly_journals
  SET status = p_next_status,
      work_summary = COALESCE(p_work_summary, work_summary),
      results_summary = COALESCE(p_results_summary, results_summary),
      blockers_summary = COALESCE(p_blockers_summary, blockers_summary),
      next_plan = COALESCE(p_next_plan, next_plan),
      evidence_links = COALESCE(p_evidence_links, evidence_links),
      kpi_metrics = COALESCE(p_kpi_metrics, kpi_metrics),
      kpi_summary = COALESCE(p_kpi_summary, kpi_summary),
      kpi_published = CASE WHEN p_next_status = 'Đã duyệt' THEN TRUE WHEN p_next_status IN ('Yêu cầu sửa', 'Mở lại') THEN FALSE ELSE kpi_published END,
      reviewed_by = CASE WHEN v_is_reviewer AND p_next_status IN ('Đã duyệt', 'Yêu cầu sửa', 'Mở lại') THEN v_actor ELSE reviewed_by END,
      reviewed_at = CASE WHEN v_is_reviewer AND p_next_status IN ('Đã duyệt', 'Yêu cầu sửa', 'Mở lại') THEN timezone('utc', now()) ELSE reviewed_at END,
      revision = v_new_rev,
      updated_at = timezone('utc', now())
  WHERE id = v_journal.id
  RETURNING * INTO v_journal;

  INSERT INTO public.weekly_journal_revisions (journal_id, revision_number, status, snapshot, actor_id, reason)
  VALUES (
    v_journal.id,
    v_new_rev,
    v_journal.status,
    jsonb_build_object(
      'work_summary', v_journal.work_summary,
      'results_summary', v_journal.results_summary,
      'blockers_summary', v_journal.blockers_summary,
      'next_plan', v_journal.next_plan,
      'kpi_metrics', v_journal.kpi_metrics,
      'kpi_summary', v_journal.kpi_summary
    ),
    v_actor,
    COALESCE(p_reason, '')
  );

  IF p_next_status = 'Đã duyệt' AND p_kpi_summary IS NOT NULL THEN
    SELECT program_version_id INTO v_program_version_id FROM public.intake_memberships WHERE id = v_journal.membership_id;
    INSERT INTO public.kpi_snapshots (
      journal_id, program_version_id, learner_id, period_code, overall_percent, classification, breakdown, published
    ) VALUES (
      v_journal.id,
      v_program_version_id,
      v_journal.learner_id,
      v_journal.period_code,
      p_overall_percent,
      COALESCE(p_classification, 'Đạt'),
      p_kpi_summary,
      TRUE
    );
  END IF;

  RETURN v_journal;
END;
$$;
