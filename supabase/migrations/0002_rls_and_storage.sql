-- SSI Training Fullstack — Migration 0002: Row Level Security (RLS) & Private Storage Policies
-- Security principle: NEVER rely on client-writable user_metadata; always resolve role/status from public.profiles.

-- ============================================================
-- 1. SECURITY DEFINER HELPER FUNCTIONS (avoid RLS recursion)
-- ============================================================

CREATE OR REPLACE FUNCTION public.app_current_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.app_is_active_user()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.app_is_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.app_is_assigned_mentor(target_intake_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.intake_mentors im ON im.mentor_id = p.id
    WHERE p.id = auth.uid()
      AND p.role = 'mentor'
      AND p.account_status = 'active'
      AND im.intake_id = target_intake_id
      AND im.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.app_can_access_course(target_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.account_status = 'active' AND (
      p.role IN ('admin', 'manager')
      OR EXISTS (
        SELECT 1 FROM public.courses c
        JOIN public.intake_mentors im ON im.intake_id = c.intake_id
        WHERE c.id = target_course_id AND im.mentor_id = auth.uid() AND im.is_active = TRUE
      )
      OR EXISTS (
        SELECT 1 FROM public.course_enrollments ce
        WHERE ce.course_id = target_course_id AND ce.user_id = auth.uid() AND ce.status = 'active'
      )
    )
  );
$$;

-- ============================================================
-- 2. ENABLE RLS ON ALL TABLES
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_login_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intake_mentors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intake_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lifecycle_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submission_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.makeup_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_correction_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_journals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_journal_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentoring_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentoring_private_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentoring_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.baseline_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 3. POLICIES
-- ============================================================

-- auth_login_aliases & auth_rate_limits & notification_delivery_ledger: NO client policies (service role only)
CREATE POLICY "deny_all_aliases" ON public.auth_login_aliases FOR ALL USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY "deny_all_rate_limits" ON public.auth_rate_limits FOR ALL USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY "deny_all_delivery_ledger" ON public.notification_delivery_ledger FOR ALL USING (FALSE) WITH CHECK (FALSE);

-- profiles: active user sees own profile; admin sees all; mentor sees learners in assigned intakes; manager sees NO PII profiles directly (uses aggregate report endpoints)
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT USING (
  public.app_is_active_user() AND (
    id = auth.uid()
    OR public.app_is_admin()
    OR (
      public.app_current_role() = 'mentor' AND EXISTS (
        SELECT 1 FROM public.intake_memberships im
        WHERE im.user_id = profiles.id AND public.app_is_assigned_mentor(im.intake_id)
      )
    )
  )
);
CREATE POLICY "profiles_admin_write" ON public.profiles FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

-- programs & program_versions
CREATE POLICY "programs_select" ON public.programs FOR SELECT USING (public.app_is_active_user());
CREATE POLICY "programs_admin_write" ON public.programs FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());
CREATE POLICY "program_versions_select" ON public.program_versions FOR SELECT USING (public.app_is_active_user());
CREATE POLICY "program_versions_admin_write" ON public.program_versions FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

-- intakes & intake_mentors
CREATE POLICY "intakes_select" ON public.intakes FOR SELECT USING (
  public.app_is_active_user() AND (
    public.app_current_role() IN ('admin', 'manager')
    OR public.app_is_assigned_mentor(id)
    OR EXISTS (SELECT 1 FROM public.intake_memberships im WHERE im.intake_id = intakes.id AND im.user_id = auth.uid())
  )
);
CREATE POLICY "intakes_admin_write" ON public.intakes FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());
CREATE POLICY "intake_mentors_select" ON public.intake_mentors FOR SELECT USING (public.app_is_active_user());
CREATE POLICY "intake_mentors_admin_write" ON public.intake_mentors FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

-- intake_memberships (note: private_note excluded at API layer for learner/manager)
CREATE POLICY "memberships_select" ON public.intake_memberships FOR SELECT USING (
  public.app_is_active_user() AND (
    user_id = auth.uid()
    OR public.app_is_admin()
    OR public.app_is_assigned_mentor(intake_id)
  )
);
CREATE POLICY "memberships_admin_write" ON public.intake_memberships FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

CREATE POLICY "lifecycle_history_select" ON public.lifecycle_history FOR SELECT USING (
  public.app_is_active_user() AND (user_id = auth.uid() OR public.app_is_admin())
);
CREATE POLICY "lifecycle_history_admin_insert" ON public.lifecycle_history FOR INSERT WITH CHECK (public.app_is_admin());

-- courses, sections, materials, enrollments, progress
CREATE POLICY "courses_select" ON public.courses FOR SELECT USING (public.app_can_access_course(id));
CREATE POLICY "courses_admin_write" ON public.courses FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

CREATE POLICY "sections_select" ON public.course_sections FOR SELECT USING (public.app_can_access_course(course_id));
CREATE POLICY "sections_write" ON public.course_sections FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

CREATE POLICY "materials_select" ON public.learning_materials FOR SELECT USING (public.app_can_access_course(course_id));
CREATE POLICY "materials_write" ON public.learning_materials FOR ALL USING (
  public.app_is_admin() OR EXISTS (
    SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id)
  )
) WITH CHECK (
  public.app_is_admin() OR EXISTS (
    SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id)
  )
);

CREATE POLICY "enrollments_select" ON public.course_enrollments FOR SELECT USING (
  public.app_is_active_user() AND (
    user_id = auth.uid()
    OR public.app_is_admin()
    OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id))
  )
);
CREATE POLICY "enrollments_admin_write" ON public.course_enrollments FOR ALL USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

CREATE POLICY "material_progress_select" ON public.material_progress FOR SELECT USING (
  public.app_is_active_user() AND (
    user_id = auth.uid() OR public.app_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.learning_materials lm JOIN public.courses c ON c.id = lm.course_id
      WHERE lm.id = material_id AND public.app_is_assigned_mentor(c.intake_id)
    )
  )
);
CREATE POLICY "material_progress_self_write" ON public.material_progress FOR ALL
  USING (public.app_is_active_user() AND user_id = auth.uid())
  WITH CHECK (public.app_is_active_user() AND user_id = auth.uid());

-- assignments & submissions
CREATE POLICY "assignments_select" ON public.assignments FOR SELECT USING (public.app_can_access_course(course_id));
CREATE POLICY "assignments_write" ON public.assignments FOR ALL USING (
  public.app_is_admin() OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id))
) WITH CHECK (
  public.app_is_admin() OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id))
);

CREATE POLICY "submissions_select" ON public.assignment_submissions FOR SELECT USING (
  public.app_is_active_user() AND (
    learner_id = auth.uid() OR public.app_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.assignments a JOIN public.courses c ON c.id = a.course_id
      WHERE a.id = assignment_id AND public.app_is_assigned_mentor(c.intake_id)
    )
  )
);
CREATE POLICY "submissions_learner_upsert" ON public.assignment_submissions FOR INSERT WITH CHECK (
  public.app_is_active_user() AND learner_id = auth.uid()
);
CREATE POLICY "submissions_update" ON public.assignment_submissions FOR UPDATE USING (
  public.app_is_active_user() AND (
    learner_id = auth.uid() OR public.app_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.assignments a JOIN public.courses c ON c.id = a.course_id
      WHERE a.id = assignment_id AND public.app_is_assigned_mentor(c.intake_id)
    )
  )
);

CREATE POLICY "sub_revisions_select" ON public.assignment_submission_revisions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.assignment_submissions s
    WHERE s.id = submission_id AND (
      s.learner_id = auth.uid() OR public.app_is_admin()
      OR EXISTS (
        SELECT 1 FROM public.assignments a JOIN public.courses c ON c.id = a.course_id
        WHERE a.id = s.assignment_id AND public.app_is_assigned_mentor(c.intake_id)
      )
    )
  )
);

-- quizzes & STRICTLY PRIVATE quiz_answer_keys
CREATE POLICY "quizzes_select" ON public.quizzes FOR SELECT USING (public.app_can_access_course(course_id));
CREATE POLICY "quizzes_write" ON public.quizzes FOR ALL USING (
  public.app_is_admin() OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id))
);
CREATE POLICY "quiz_questions_select" ON public.quiz_questions FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.quizzes q WHERE q.id = quiz_id AND public.app_can_access_course(q.course_id))
);
CREATE POLICY "quiz_answer_keys_admin_mentor_only" ON public.quiz_answer_keys FOR ALL USING (
  public.app_is_admin() OR EXISTS (
    SELECT 1 FROM public.quiz_questions qq JOIN public.quizzes q ON q.id = qq.quiz_id JOIN public.courses c ON c.id = q.course_id
    WHERE qq.id = question_id AND public.app_is_assigned_mentor(c.intake_id)
  )
);

CREATE POLICY "quiz_attempts_select" ON public.quiz_attempts FOR SELECT USING (
  public.app_is_active_user() AND (
    learner_id = auth.uid() OR public.app_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.quizzes q JOIN public.courses c ON c.id = q.course_id
      WHERE q.id = quiz_id AND public.app_is_assigned_mentor(c.intake_id)
    )
  )
);
CREATE POLICY "quiz_attempts_self_insert" ON public.quiz_attempts FOR INSERT WITH CHECK (
  public.app_is_active_user() AND learner_id = auth.uid()
);
CREATE POLICY "quiz_answers_self" ON public.quiz_answers FOR ALL USING (
  EXISTS (SELECT 1 FROM public.quiz_attempts qa WHERE qa.id = attempt_id AND (qa.learner_id = auth.uid() OR public.app_is_admin()))
);

-- attendance_records (strict self-approval prevention at DB level too!)
CREATE POLICY "attendance_select" ON public.attendance_records FOR SELECT USING (
  public.app_is_active_user() AND (
    user_id = auth.uid()
    OR public.app_is_admin()
    OR public.app_is_assigned_mentor(intake_id)
  )
);
CREATE POLICY "attendance_learner_clock" ON public.attendance_records FOR INSERT WITH CHECK (
  public.app_is_active_user() AND user_id = auth.uid()
);
CREATE POLICY "attendance_update_scoped" ON public.attendance_records FOR UPDATE USING (
  public.app_is_active_user() AND (
    (user_id = auth.uid() AND archived = FALSE) -- Self checkout only; verification fields gated by RPC/triggers
    OR (public.app_is_admin() AND user_id <> auth.uid())
    OR (public.app_is_assigned_mentor(intake_id) AND user_id <> auth.uid())
  )
);

CREATE POLICY "attendance_audit_select" ON public.attendance_audit_logs FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.attendance_records ar
    WHERE ar.id = attendance_id AND (ar.user_id = auth.uid() OR public.app_is_admin() OR public.app_is_assigned_mentor(ar.intake_id))
  )
);

-- weekly_journals & checklist & mentoring
CREATE POLICY "journals_select" ON public.weekly_journals FOR SELECT USING (
  public.app_is_active_user() AND (
    learner_id = auth.uid() OR public.app_is_admin()
    OR EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND public.app_is_assigned_mentor(c.intake_id))
  )
);
CREATE POLICY "mentoring_private_notes_no_learner_no_manager" ON public.mentoring_private_notes FOR ALL USING (
  public.app_is_active_user() AND (
    public.app_is_admin()
    OR EXISTS (
      SELECT 1 FROM public.mentoring_meetings mm
      WHERE mm.id = meeting_id AND public.app_is_assigned_mentor(mm.intake_id)
    )
  )
);

-- notifications: strictly recipient only
CREATE POLICY "notifications_self" ON public.notifications FOR ALL
  USING (public.app_is_active_user() AND recipient_id = auth.uid())
  WITH CHECK (public.app_is_active_user() AND recipient_id = auth.uid());

-- support_tickets
CREATE POLICY "support_tickets_select" ON public.support_tickets FOR SELECT USING (
  public.app_is_active_user() AND (user_id = auth.uid() OR public.app_is_admin())
);
CREATE POLICY "support_tickets_insert" ON public.support_tickets FOR INSERT WITH CHECK (
  public.app_is_active_user() AND user_id = auth.uid()
);

-- file_objects: owner, admin, or mentor of course
CREATE POLICY "file_objects_select" ON public.file_objects FOR SELECT USING (
  public.app_is_active_user() AND (
    owner_id = auth.uid()
    OR public.app_is_admin()
    OR (course_id IS NOT NULL AND public.app_can_access_course(course_id))
  )
);
CREATE POLICY "file_objects_insert" ON public.file_objects FOR INSERT WITH CHECK (
  public.app_is_active_user() AND owner_id = auth.uid()
);

-- audit_logs: read-only for admin; never update/delete
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs FOR SELECT USING (public.app_is_admin());

-- ============================================================
-- 4. PRIVATE SUPABASE STORAGE BUCKET
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ssi-private-files',
  'ssi-private-files',
  FALSE,
  15728640,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "ssi_private_storage_select" ON storage.objects FOR SELECT
USING (
  bucket_id = 'ssi-private-files'
  AND public.app_is_active_user()
  AND EXISTS (
    SELECT 1 FROM public.file_objects fo
    WHERE fo.storage_path = storage.objects.name
      AND (
        fo.owner_id = auth.uid()
        OR public.app_is_admin()
        OR (fo.course_id IS NOT NULL AND public.app_can_access_course(fo.course_id))
      )
  )
);

CREATE POLICY "ssi_private_storage_insert" ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'ssi-private-files'
  AND public.app_is_active_user()
  AND (storage.foldername(name))[1] = auth.uid()::text
);
