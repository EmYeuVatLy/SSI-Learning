-- Keep metadata and actual SQL field names aligned with the generated database types.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.guard_evidence_file()'::regprocedure) INTO definition;
 EXECUTE replace(definition,'NEW.file_id','NEW.file_object_id');
 SELECT pg_get_functiondef('public.app_can_upload_file(text,uuid,uuid)'::regprocedure) INTO definition;
 EXECUTE replace(definition,'x.status IN (''Nháp'',''Yêu cầu sửa'')','x.status IN (''Nháp'',''Chưa nộp'',''Yêu cầu sửa'')');
END $$;

CREATE FUNCTION public.guard_practice_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE intake uuid; learner uuid; course uuid; m intake_memberships;
BEGIN
 IF TG_TABLE_NAME='baseline_snapshots' THEN
   SELECT * INTO m FROM intake_memberships WHERE id=NEW.membership_id;
   intake:=m.intake_id;learner:=NEW.learner_id;course:=NEW.course_id;
   IF m.user_id IS DISTINCT FROM learner THEN RAISE EXCEPTION 'Hiện trạng không thuộc hồ sơ'; END IF;
 ELSIF TG_TABLE_NAME='session_attendance' THEN
   SELECT s.intake_id,s.course_id INTO intake,course FROM training_sessions s WHERE s.id=NEW.session_id;
   learner:=NEW.learner_id;
   IF NOT EXISTS(SELECT 1 FROM course_enrollments WHERE course_id=course AND user_id=learner) THEN RAISE EXCEPTION 'Người học chưa được ghi danh buổi học'; END IF;
   IF auth.uid()=learner AND auth.role()<>'service_role' THEN RAISE EXCEPTION 'Không tự xác nhận điểm danh'; END IF;
 ELSE intake:=NEW.intake_id;learner:=NEW.learner_id;course:=NEW.course_id;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM intake_memberships WHERE intake_id=intake AND user_id=learner) THEN RAISE EXCEPTION 'Người học không thuộc đợt'; END IF;
 IF course IS NOT NULL AND NOT EXISTS(SELECT 1 FROM courses WHERE id=course AND intake_id=intake) THEN RAISE EXCEPTION 'Khóa học không thuộc đợt'; END IF;
 IF TG_TABLE_NAME='mentoring_tasks' AND auth.uid()=learner AND NOT EXISTS(
 SELECT 1 FROM intake_memberships WHERE intake_id=intake AND user_id=learner AND status='Đang tham gia' AND is_current) THEN RAISE EXCEPTION 'Hồ sơ đã đình chỉ quyền nộp'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_task_scope BEFORE INSERT OR UPDATE ON public.mentoring_tasks FOR EACH ROW EXECUTE FUNCTION guard_practice_scope();
CREATE TRIGGER check_meeting_scope BEFORE INSERT OR UPDATE ON public.mentoring_meetings FOR EACH ROW EXECUTE FUNCTION guard_practice_scope();
CREATE TRIGGER check_baseline_scope BEFORE INSERT OR UPDATE ON public.baseline_snapshots FOR EACH ROW EXECUTE FUNCTION guard_practice_scope();
CREATE TRIGGER check_session_scope BEFORE INSERT OR UPDATE ON public.session_attendance FOR EACH ROW EXECUTE FUNCTION guard_practice_scope();
