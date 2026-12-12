ALTER TABLE public.training_sessions ADD COLUMN revision integer NOT NULL DEFAULT 1;
CREATE FUNCTION public.rpc_save_training_session(p_id uuid,p_course uuid,p_expected integer,p_input jsonb) RETURNS public.training_sessions
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s training_sessions; old training_sessions; c courses; next_order integer;
BEGIN
 SELECT * INTO c FROM courses WHERE id=p_course;
 IF c.id IS NULL OR NOT app_can_review_course(p_course) THEN RAISE EXCEPTION 'Không có quyền sửa lịch khóa học'; END IF;
 IF length(btrim(coalesce(p_input->>'title','')))<2 OR length(btrim(coalesce(p_input->>'reason','')))<3 THEN RAISE EXCEPTION 'Cần tên buổi và lý do thay đổi'; END IF;
 IF (p_input->>'scheduledEnd')::timestamptz <= (p_input->>'scheduledStart')::timestamptz THEN RAISE EXCEPTION 'Giờ kết thúc phải sau giờ bắt đầu'; END IF;
 IF p_input->>'locationOrLink' ~* '^([a-z]+:)' AND p_input->>'locationOrLink' !~* '^https?://' THEN RAISE EXCEPTION 'Liên kết lịch học phải dùng http hoặc https'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('schedule:'||p_course::text,0));
 IF p_id IS NULL THEN
   SELECT coalesce(max(session_order),0)+1 INTO next_order FROM training_sessions WHERE course_id=p_course;
   INSERT INTO training_sessions(course_id,intake_id,title,session_order,scheduled_start,scheduled_end,location_or_link,instructor_id)
   VALUES(p_course,c.intake_id,p_input->>'title',next_order,(p_input->>'scheduledStart')::timestamptz,(p_input->>'scheduledEnd')::timestamptz,coalesce(p_input->>'locationOrLink',''),auth.uid()) RETURNING * INTO s;
 ELSE
   SELECT * INTO old FROM training_sessions WHERE id=p_id AND course_id=p_course FOR UPDATE;
   IF old.id IS NULL THEN RAISE EXCEPTION 'Không tìm thấy buổi học'; END IF;
   IF old.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
   IF EXISTS(SELECT 1 FROM session_attendance WHERE session_id=old.id AND status<>'Chưa điểm danh') AND
    ((p_input->>'scheduledStart')::timestamptz<>old.scheduled_start OR (p_input->>'scheduledEnd')::timestamptz<>old.scheduled_end) THEN
    RAISE EXCEPTION 'Buổi đã điểm danh phải giữ lịch gốc; hãy tạo buổi bổ sung';
   END IF;
   UPDATE training_sessions SET title=p_input->>'title',scheduled_start=(p_input->>'scheduledStart')::timestamptz,
    scheduled_end=(p_input->>'scheduledEnd')::timestamptz,location_or_link=coalesce(p_input->>'locationOrLink',''),revision=revision+1
    WHERE id=old.id RETURNING * INTO s;
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),CASE WHEN p_id IS NULL THEN 'CREATE_TRAINING_SESSION' ELSE 'UPDATE_TRAINING_SESSION' END,'training_session',s.id::text,to_jsonb(old),to_jsonb(s),p_input->>'reason');
 RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.rpc_save_training_session(uuid,uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_save_training_session(uuid,uuid,integer,jsonb) TO authenticated,service_role;
REVOKE INSERT,UPDATE,DELETE ON public.training_sessions FROM authenticated;

CREATE FUNCTION public.validate_quiz_answer_shape() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q quiz_questions; choices integer; distinct_choices integer;
BEGIN
 SELECT * INTO q FROM quiz_questions WHERE id=NEW.question_id;
 IF jsonb_typeof(NEW.selected_indices)<>'array' THEN RAISE EXCEPTION 'Danh sách lựa chọn không hợp lệ'; END IF;
 SELECT count(*),count(DISTINCT x) INTO choices,distinct_choices FROM jsonb_array_elements(NEW.selected_indices) x;
 IF choices<>distinct_choices OR EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.selected_indices) x WHERE jsonb_typeof(x)<>'number' OR x::text!~'^[0-9]+$') THEN RAISE EXCEPTION 'Lựa chọn bị trùng hoặc không phải số nguyên'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(NEW.selected_indices) x WHERE x::integer>=jsonb_array_length(q.options)) THEN RAISE EXCEPTION 'Lựa chọn ngoài câu hỏi'; END IF;
 IF q.question_type IN ('single_choice','true_false') AND choices>1 THEN RAISE EXCEPTION 'Câu hỏi chỉ được chọn một phương án'; END IF;
 IF q.question_type='essay' AND choices<>0 THEN RAISE EXCEPTION 'Câu tự luận không có lựa chọn'; END IF;
 IF length(NEW.essay_text)>20000 THEN RAISE EXCEPTION 'Nội dung tự luận quá dài'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_answer_shape BEFORE INSERT OR UPDATE ON public.quiz_answers FOR EACH ROW EXECUTE FUNCTION validate_quiz_answer_shape();

CREATE FUNCTION public.guard_makeup_attendance_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='Học bù' AND NOT EXISTS(SELECT 1 FROM makeup_links WHERE missed_attendance_id=NEW.id AND status='Đã duyệt') THEN
   RAISE EXCEPTION 'Cần yêu cầu học bù đã được duyệt và liên kết buổi gốc';
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER enforce_makeup_link BEFORE INSERT OR UPDATE ON public.session_attendance FOR EACH ROW EXECUTE FUNCTION guard_makeup_attendance_status();
