ALTER TABLE public.quiz_answers ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>0),ADD COLUMN request_id uuid;
-- Legacy clients continue to write; every answer edit still advances the CAS.
CREATE FUNCTION public.advance_quiz_answer_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='INSERT' THEN NEW.revision:=1;
 ELSIF NEW.selected_indices IS DISTINCT FROM OLD.selected_indices OR NEW.essay_text IS DISTINCT FROM OLD.essay_text OR NEW.request_id IS DISTINCT FROM OLD.request_id THEN NEW.revision:=OLD.revision+1;
 ELSE NEW.revision:=OLD.revision; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.advance_quiz_answer_revision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_answer_revision BEFORE INSERT OR UPDATE ON public.quiz_answers FOR EACH ROW EXECUTE FUNCTION public.advance_quiz_answer_revision();
CREATE FUNCTION public.rpc_save_quiz_answer(p_attempt uuid,p_question uuid,p_selected integer[],p_essay text,p_revision integer,p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record;r quiz_answers;q quiz_questions;
BEGIN
 SELECT * INTO a FROM app_lock_own_quiz_attempt(p_attempt);
 IF a.id IS NULL OR NOT app_has_live_session() OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Lượt làm bài ngoài quyền'; END IF;
 IF p_request IS NULL OR p_revision IS NULL OR p_revision<0 OR p_selected IS NULL OR p_essay IS NULL OR length(p_essay)>100000 THEN RAISE EXCEPTION 'Câu trả lời không hợp lệ'; END IF;
 SELECT * INTO q FROM quiz_questions WHERE id=p_question AND quiz_id=a.quiz_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Câu hỏi ngoài bài kiểm tra'; END IF;
 SELECT * INTO r FROM quiz_answers WHERE attempt_id=p_attempt AND question_id=p_question FOR UPDATE;
 IF r.request_id=p_request THEN
  IF r.selected_indices IS DISTINCT FROM to_jsonb(p_selected) OR r.essay_text IS DISTINCT FROM p_essay THEN RAISE EXCEPTION 'CONFLICT: Mã lưu đã được dùng cho nội dung khác'; END IF;
 ELSIF a.status<>'Đang làm' OR clock_timestamp()>=a.expires_at THEN RAISE EXCEPTION 'ATTEMPT_CLOSED: Đã hết giờ hoặc chốt bài';
 ELSIF coalesce(r.revision,0)<>p_revision THEN RAISE EXCEPTION 'CONFLICT: Đáp án đã đổi ở phiên khác; tải lại để đối chiếu';
 ELSE
  IF q.question_type='essay' AND cardinality(p_selected)>0 OR q.question_type<>'essay' AND p_essay<>'' OR q.question_type='single_choice' AND cardinality(p_selected)>1 OR cardinality(p_selected)<>(SELECT count(DISTINCT n) FROM unnest(p_selected) n) OR EXISTS(SELECT 1 FROM unnest(p_selected) n WHERE n<0 OR n>=jsonb_array_length(q.options)) THEN RAISE EXCEPTION 'Nội dung đáp án sai định dạng'; END IF;
  INSERT INTO quiz_answers(attempt_id,question_id,selected_indices,essay_text,request_id,updated_at) VALUES(p_attempt,p_question,to_jsonb(p_selected),p_essay,p_request,clock_timestamp())
  ON CONFLICT(attempt_id,question_id) DO UPDATE SET selected_indices=excluded.selected_indices,essay_text=excluded.essay_text,request_id=excluded.request_id,updated_at=excluded.updated_at RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('id',r.id,'attempt_id',r.attempt_id,'question_id',r.question_id,'selected_indices',r.selected_indices,'essay_text',r.essay_text,'revision',r.revision,'updated_at',r.updated_at);
END $$;
REVOKE ALL ON FUNCTION public.rpc_save_quiz_answer(uuid,uuid,integer[],text,integer,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_save_quiz_answer(uuid,uuid,integer[],text,integer,uuid) TO authenticated;
