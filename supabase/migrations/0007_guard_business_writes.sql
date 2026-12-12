-- RLS selects rows; these guards also constrain fields, state and server time.
-- A learner must not bypass the HTTP API by calling PostgREST directly.
CREATE FUNCTION public.guard_business_write() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE course uuid; attempt public.quiz_attempts; quiz public.quizzes; assignment public.assignments; actor uuid:=auth.uid();
BEGIN
 IF current_user='postgres' OR auth.role()='service_role' THEN RETURN NEW; END IF;
 IF NOT app_is_active_user() THEN RAISE EXCEPTION 'Tài khoản không hoạt động'; END IF;
 IF TG_TABLE_NAME='assignment_submissions' THEN
   SELECT * INTO assignment FROM assignments WHERE id=NEW.assignment_id;
   IF assignment.id IS NULL THEN RAISE EXCEPTION 'Bài tập không tồn tại'; END IF;
   IF app_can_review_course(assignment.course_id) AND NEW.learner_id<>actor THEN RETURN NEW; END IF;
   IF NEW.learner_id<>actor OR NOT app_can_access_course(assignment.course_id) THEN RAISE EXCEPTION 'Không có quyền nộp bài'; END IF;
   IF NEW.status NOT IN ('Nháp','Đã nộp') OR NEW.graded_by IS NOT NULL OR NEW.graded_at IS NOT NULL OR NEW.score IS NOT NULL OR NEW.feedback<>'' THEN RAISE EXCEPTION 'Người học không được tự chấm bài'; END IF;
   IF TG_OP='UPDATE' THEN
     IF OLD.status NOT IN ('Nháp','Yêu cầu nộp lại') OR NEW.assignment_id<>OLD.assignment_id OR NEW.learner_id<>OLD.learner_id THEN RAISE EXCEPTION 'Bài đã nộp cần người phụ trách mở lại'; END IF;
     IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
   END IF;
   IF assignment.lock_at IS NOT NULL AND now()>assignment.lock_at THEN RAISE EXCEPTION 'Bài tập đã khóa nộp'; END IF;
   IF NEW.status='Đã nộp' AND NOT assignment.allow_late AND now()>assignment.due_at THEN RAISE EXCEPTION 'Không cho nộp muộn'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.latest_attachments) a WHERE NOT EXISTS(
     SELECT 1 FROM file_objects f WHERE f.id::text=a->>'fileId' AND f.owner_id=actor AND f.entity_type='assignment_submission' AND f.entity_id=assignment.id)) THEN RAISE EXCEPTION 'Tệp đính kèm chưa tải lên hoặc không thuộc bài nộp'; END IF;
   NEW.submitted_at:=CASE WHEN NEW.status='Đã nộp' THEN now() ELSE NULL END;
   NEW.is_late:=NEW.status='Đã nộp' AND now()>assignment.due_at;
 ELSIF TG_TABLE_NAME='quiz_attempts' THEN
   SELECT * INTO quiz FROM quizzes WHERE id=NEW.quiz_id;
   IF quiz.id IS NULL OR NEW.learner_id<>actor OR NOT app_can_access_course(quiz.course_id) THEN RAISE EXCEPTION 'Không có quyền làm bài'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(actor::text||quiz.id::text,0));
   IF quiz.due_at IS NOT NULL AND now()>=quiz.due_at THEN RAISE EXCEPTION 'Đã hết hạn bài kiểm tra'; END IF;
   IF EXISTS(SELECT 1 FROM quiz_attempts WHERE learner_id=actor AND quiz_id=quiz.id AND status='Đang làm') THEN RAISE EXCEPTION 'Đã có lượt đang làm'; END IF;
   IF (SELECT count(*) FROM quiz_attempts WHERE learner_id=actor AND quiz_id=quiz.id)>=quiz.max_attempts THEN RAISE EXCEPTION 'Đã hết lượt'; END IF;
   NEW.started_at:=now(); NEW.expires_at:=least(now()+make_interval(mins=>quiz.duration_minutes),quiz.due_at);
   NEW.status:='Đang làm'; NEW.objective_score:=NULL; NEW.essay_score:=NULL; NEW.total_score:=NULL; NEW.submitted_at:=NULL;
 ELSIF TG_TABLE_NAME='quiz_answers' THEN
   SELECT * INTO attempt FROM quiz_attempts WHERE id=NEW.attempt_id FOR UPDATE;
   IF attempt.id IS NULL OR attempt.learner_id<>actor OR attempt.status<>'Đang làm' OR now()>=attempt.expires_at THEN RAISE EXCEPTION 'Lượt làm đã đóng hoặc không thuộc bạn'; END IF;
   SELECT q.course_id INTO course FROM quizzes q WHERE q.id=attempt.quiz_id;
   IF NOT app_can_access_course(course) OR NOT EXISTS(SELECT 1 FROM quiz_questions WHERE id=NEW.question_id AND quiz_id=attempt.quiz_id) THEN RAISE EXCEPTION 'Câu hỏi không thuộc lượt làm'; END IF;
   IF NEW.awarded_points IS NOT NULL OR NEW.grader_feedback<>'' THEN RAISE EXCEPTION 'Người học không được tự cho điểm'; END IF;
   IF TG_OP='UPDATE' AND (NEW.attempt_id<>OLD.attempt_id OR NEW.question_id<>OLD.question_id) THEN RAISE EXCEPTION 'Không đổi đối tượng câu trả lời'; END IF;
 ELSIF TG_TABLE_NAME='checklist_items' THEN
   IF app_can_review_course(NEW.course_id) AND NEW.learner_id<>actor THEN RETURN NEW; END IF;
   IF TG_OP<>'UPDATE' OR NEW.learner_id<>actor OR NOT app_can_access_course(NEW.course_id) OR OLD.status NOT IN ('Nháp','Yêu cầu sửa') OR NEW.status NOT IN ('Nháp','Đã gửi') THEN RAISE EXCEPTION 'Không có quyền cập nhật checklist'; END IF;
   IF (to_jsonb(NEW)-ARRAY['status','evidence_text','evidence_file_id','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','evidence_text','evidence_file_id','updated_at']) THEN RAISE EXCEPTION 'Không được thay nội dung hoặc phê duyệt checklist'; END IF;
 ELSIF TG_TABLE_NAME='mentoring_tasks' THEN
   IF app_is_admin() OR app_is_assigned_mentor(NEW.intake_id) THEN RETURN NEW; END IF;
   IF TG_OP<>'UPDATE' OR NEW.learner_id<>actor OR OLD.status NOT IN ('Chưa nộp','Yêu cầu sửa') OR NEW.status<>'Đã gửi' THEN RAISE EXCEPTION 'Không được tự duyệt công việc'; END IF;
   IF (to_jsonb(NEW)-ARRAY['status','evidence_text','evidence_file_id','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','evidence_text','evidence_file_id','updated_at']) THEN RAISE EXCEPTION 'Không được đổi phạm vi hoặc phản hồi công việc'; END IF;
 ELSIF TG_TABLE_NAME='material_progress' THEN
   SELECT course_id INTO course FROM learning_materials WHERE id=NEW.material_id;
   IF NEW.user_id<>actor OR NOT app_can_access_course(course) THEN RAISE EXCEPTION 'Học liệu ngoài quyền'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_submission BEFORE INSERT OR UPDATE ON public.assignment_submissions FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();
CREATE TRIGGER guard_quiz_start BEFORE INSERT ON public.quiz_attempts FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();
CREATE TRIGGER guard_quiz_answer BEFORE INSERT OR UPDATE ON public.quiz_answers FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();
CREATE TRIGGER guard_checklist BEFORE INSERT OR UPDATE ON public.checklist_items FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();
CREATE TRIGGER guard_task BEFORE INSERT OR UPDATE ON public.mentoring_tasks FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();
CREATE TRIGGER guard_material_progress BEFORE INSERT OR UPDATE ON public.material_progress FOR EACH ROW EXECUTE FUNCTION public.guard_business_write();

-- Cohort membership does not confer permission to read another learner's files.
CREATE FUNCTION public.app_can_read_file(target_file_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM file_objects f WHERE f.id=target_file_id AND (
  f.owner_id=auth.uid() OR app_is_admin() OR app_can_review_course(f.course_id)
  OR (f.entity_type IN ('material','assignment_prompt') AND app_can_access_course(f.course_id))));
$$;
DROP POLICY file_objects_select ON public.file_objects;
CREATE POLICY file_objects_select ON public.file_objects FOR SELECT USING(app_can_read_file(id));
DROP POLICY ssi_private_storage_select ON storage.objects;
CREATE POLICY ssi_private_storage_select ON storage.objects FOR SELECT USING(bucket_id='ssi-private-files' AND EXISTS(
 SELECT 1 FROM public.file_objects f WHERE f.storage_path=storage.objects.name AND public.app_can_read_file(f.id)));
REVOKE DELETE ON public.quiz_answers,public.assignment_submissions FROM authenticated;
