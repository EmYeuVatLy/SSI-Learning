-- Complete the policies missing from the generated baseline. Managers obtain
-- aggregates through the reporting gateway and cannot read learner records.
CREATE OR REPLACE FUNCTION public.app_can_review_course(target_course_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.app_is_admin() OR EXISTS(SELECT 1 FROM courses c WHERE c.id=target_course_id AND public.app_is_assigned_mentor(c.intake_id));
$$;
CREATE OR REPLACE FUNCTION public.app_can_access_course(target_course_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND (app_can_review_course(target_course_id) OR EXISTS(
   SELECT 1 FROM course_enrollments ce JOIN intake_memberships m ON m.id=ce.membership_id
   WHERE ce.course_id=target_course_id AND ce.user_id=auth.uid() AND ce.status='active'
   AND m.user_id=auth.uid() AND m.status='Đang tham gia'));
$$;
CREATE OR REPLACE FUNCTION public.app_can_read_member(target_membership_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM intake_memberships m
 WHERE m.id=target_membership_id AND (m.user_id=auth.uid() OR app_is_admin() OR app_is_assigned_mentor(m.intake_id)));
$$;

-- A column on a readable membership row is readable through PostgREST even
-- when an API omits it. Private notes therefore live in a separate table.
CREATE TABLE public.membership_private_notes(
 membership_id uuid PRIMARY KEY REFERENCES public.intake_memberships(id) ON DELETE CASCADE,
 note text NOT NULL DEFAULT '', updated_by uuid REFERENCES public.profiles(id), updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.membership_private_notes(membership_id,note) SELECT id,private_note FROM intake_memberships WHERE private_note<>'';
ALTER TABLE public.intake_memberships DROP COLUMN private_note;
ALTER TABLE public.membership_private_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY membership_notes_staff ON public.membership_private_notes FOR ALL USING(
 EXISTS(SELECT 1 FROM intake_memberships m WHERE m.id=membership_id AND (app_is_admin() OR app_is_assigned_mentor(m.intake_id)))) WITH CHECK(
 EXISTS(SELECT 1 FROM intake_memberships m WHERE m.id=membership_id AND (app_is_admin() OR app_is_assigned_mentor(m.intake_id))));

CREATE POLICY training_read ON public.training_sessions FOR SELECT USING(app_can_access_course(course_id));
CREATE POLICY training_write ON public.training_sessions FOR ALL USING(app_can_review_course(course_id)) WITH CHECK(app_can_review_course(course_id));
CREATE POLICY session_attendance_read ON public.session_attendance FOR SELECT USING(app_is_active_user() AND EXISTS(
 SELECT 1 FROM training_sessions s WHERE s.id=session_id AND (app_can_review_course(s.course_id) OR (learner_id=auth.uid() AND app_can_access_course(s.course_id)))));
CREATE POLICY session_attendance_write ON public.session_attendance FOR ALL USING(EXISTS(
 SELECT 1 FROM training_sessions s WHERE s.id=session_id AND app_can_review_course(s.course_id))) WITH CHECK(EXISTS(
 SELECT 1 FROM training_sessions s WHERE s.id=session_id AND app_can_review_course(s.course_id)));
CREATE POLICY makeup_read ON public.makeup_links FOR SELECT USING(EXISTS(SELECT 1 FROM session_attendance a WHERE a.id=missed_attendance_id));
CREATE POLICY makeup_insert ON public.makeup_links FOR INSERT WITH CHECK(status='Đã gửi' AND reviewed_by IS NULL AND EXISTS(
 SELECT 1 FROM session_attendance a WHERE a.id=missed_attendance_id AND a.learner_id=auth.uid()));
CREATE POLICY makeup_review ON public.makeup_links FOR UPDATE USING(EXISTS(
 SELECT 1 FROM session_attendance a JOIN training_sessions s ON s.id=a.session_id WHERE a.id=missed_attendance_id AND app_can_review_course(s.course_id))) WITH CHECK(EXISTS(
 SELECT 1 FROM session_attendance a JOIN training_sessions s ON s.id=a.session_id WHERE a.id=missed_attendance_id AND app_can_review_course(s.course_id)));

CREATE POLICY grade_items_read ON public.grade_items FOR SELECT USING(app_can_access_course(course_id));
CREATE POLICY grade_items_write ON public.grade_items FOR ALL USING(app_can_review_course(course_id)) WITH CHECK(app_can_review_course(course_id));
CREATE POLICY grades_read ON public.grades FOR SELECT USING(EXISTS(SELECT 1 FROM grade_items gi WHERE gi.id=grade_item_id AND
 (app_can_review_course(gi.course_id) OR (learner_id=auth.uid() AND NOT gi.is_hidden AND app_can_access_course(gi.course_id)))));
CREATE POLICY grades_write ON public.grades FOR ALL USING(EXISTS(SELECT 1 FROM grade_items gi WHERE gi.id=grade_item_id AND app_can_review_course(gi.course_id))) WITH CHECK(EXISTS(
 SELECT 1 FROM grade_items gi WHERE gi.id=grade_item_id AND app_can_review_course(gi.course_id)));
CREATE POLICY grade_history_read ON public.grade_history FOR SELECT USING(EXISTS(SELECT 1 FROM grades g JOIN grade_items gi ON gi.id=g.grade_item_id WHERE g.id=grade_id AND app_can_review_course(gi.course_id)));

CREATE POLICY checklist_read ON public.checklist_items FOR SELECT USING(app_can_read_member(membership_id));
CREATE POLICY checklist_write ON public.checklist_items FOR ALL USING(app_can_review_course(course_id) OR (learner_id=auth.uid() AND app_can_access_course(course_id))) WITH CHECK(app_can_review_course(course_id) OR (learner_id=auth.uid() AND app_can_access_course(course_id)));
CREATE POLICY checklist_history_read ON public.checklist_history FOR SELECT USING(EXISTS(SELECT 1 FROM checklist_items i WHERE i.id=checklist_item_id));
CREATE POLICY checklist_history_insert ON public.checklist_history FOR INSERT WITH CHECK(actor_id=auth.uid() AND EXISTS(SELECT 1 FROM checklist_items i WHERE i.id=checklist_item_id));

CREATE POLICY journal_insert ON public.weekly_journals FOR INSERT WITH CHECK(learner_id=auth.uid() AND status='Nháp' AND NOT kpi_published AND app_can_access_course(course_id) AND app_can_read_member(membership_id));
CREATE POLICY journal_revisions_read ON public.weekly_journal_revisions FOR SELECT USING(EXISTS(SELECT 1 FROM weekly_journals j WHERE j.id=journal_id));
CREATE POLICY kpi_snapshot_read ON public.kpi_snapshots FOR SELECT USING(EXISTS(SELECT 1 FROM weekly_journals j WHERE j.id=journal_id AND (app_can_review_course(j.course_id) OR (learner_id=auth.uid() AND published))));

CREATE POLICY meeting_read ON public.mentoring_meetings FOR SELECT USING(app_is_active_user() AND (app_is_admin() OR app_is_assigned_mentor(intake_id) OR (learner_id=auth.uid() AND EXISTS(
 SELECT 1 FROM intake_memberships m WHERE m.intake_id=mentoring_meetings.intake_id AND m.user_id=auth.uid() AND m.status='Đang tham gia'))));
CREATE POLICY meeting_write ON public.mentoring_meetings FOR ALL USING(app_is_admin() OR app_is_assigned_mentor(intake_id)) WITH CHECK(app_is_admin() OR app_is_assigned_mentor(intake_id));
CREATE POLICY task_read ON public.mentoring_tasks FOR SELECT USING(app_is_active_user() AND (app_is_admin() OR app_is_assigned_mentor(intake_id) OR learner_id=auth.uid()));
CREATE POLICY task_insert ON public.mentoring_tasks FOR INSERT WITH CHECK(app_is_admin() OR app_is_assigned_mentor(intake_id));
CREATE POLICY task_update ON public.mentoring_tasks FOR UPDATE USING(app_is_active_user() AND (app_is_admin() OR app_is_assigned_mentor(intake_id) OR learner_id=auth.uid())) WITH CHECK(app_is_active_user() AND (app_is_admin() OR app_is_assigned_mentor(intake_id) OR learner_id=auth.uid()));
CREATE POLICY baseline_read ON public.baseline_snapshots FOR SELECT USING(app_can_read_member(membership_id));
CREATE POLICY baseline_insert ON public.baseline_snapshots FOR INSERT WITH CHECK(recorded_by=auth.uid() AND EXISTS(SELECT 1 FROM intake_memberships m WHERE m.id=membership_id AND (app_is_admin() OR app_is_assigned_mentor(m.intake_id))));

CREATE POLICY correction_read ON public.attendance_correction_requests FOR SELECT USING(EXISTS(SELECT 1 FROM attendance_records a WHERE a.id=attendance_id));
CREATE POLICY correction_insert ON public.attendance_correction_requests FOR INSERT WITH CHECK(requester_id=auth.uid() AND EXISTS(SELECT 1 FROM attendance_records a WHERE a.id=attendance_id AND a.user_id=auth.uid()));
CREATE POLICY thread_read ON public.discussion_threads FOR SELECT USING(app_can_access_course(course_id));
CREATE POLICY thread_insert ON public.discussion_threads FOR INSERT WITH CHECK(author_id=auth.uid() AND app_can_access_course(course_id));
CREATE POLICY post_read ON public.discussion_posts FOR SELECT USING(EXISTS(SELECT 1 FROM discussion_threads t WHERE t.id=thread_id));
CREATE POLICY post_insert ON public.discussion_posts FOR INSERT WITH CHECK(author_id=auth.uid() AND EXISTS(SELECT 1 FROM discussion_threads t WHERE t.id=thread_id));

-- Explicit grants still obey RLS. Sensitive history and lifecycle transitions
-- have no raw client DML; they are performed atomically by guarded RPCs.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON public.membership_private_notes TO service_role;
GRANT INSERT,UPDATE,DELETE ON public.profiles,public.programs,public.program_versions,public.intakes,public.intake_mentors,public.intake_memberships,public.lifecycle_history,
 public.courses,public.course_sections,public.learning_materials,public.course_enrollments,public.material_progress,public.file_objects,
 public.assignments,public.assignment_submissions,public.quizzes,public.quiz_questions,public.quiz_answer_keys,public.quiz_attempts,public.quiz_answers,
 public.grade_items,public.grades,public.training_sessions,public.session_attendance,public.makeup_links,public.attendance_correction_requests,
 public.checklist_items,public.checklist_history,public.mentoring_meetings,public.mentoring_private_notes,public.mentoring_tasks,
 public.baseline_snapshots,public.discussion_threads,public.discussion_posts,public.support_tickets,public.system_settings,public.membership_private_notes TO authenticated;
GRANT INSERT ON public.weekly_journals TO authenticated;
GRANT UPDATE(read_at) ON public.notifications TO authenticated;
REVOKE ALL ON public.auth_login_aliases,public.auth_rate_limits,public.notification_delivery_ledger FROM authenticated,anon;

ALTER FUNCTION public.rpc_clock_in() SECURITY DEFINER;
ALTER FUNCTION public.rpc_clock_in() SET search_path=public;
ALTER FUNCTION public.rpc_clock_out() SECURITY DEFINER;
ALTER FUNCTION public.rpc_clock_out() SET search_path=public;
ALTER FUNCTION public.rpc_bulk_enroll_course(uuid,uuid[]) SECURITY DEFINER;
ALTER FUNCTION public.rpc_bulk_enroll_course(uuid,uuid[]) SET search_path=public;
ALTER FUNCTION public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text) SECURITY DEFINER;
ALTER FUNCTION public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text) SET search_path=public;
ALTER FUNCTION public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text) SECURITY DEFINER;
ALTER FUNCTION public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text) SET search_path=public;
