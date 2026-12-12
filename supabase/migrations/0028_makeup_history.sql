ALTER TABLE public.session_attendance ADD COLUMN original_status text;
CREATE TABLE public.session_attendance_history(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),attendance_id uuid NOT NULL REFERENCES public.session_attendance(id) ON DELETE CASCADE,
 before_status text,after_status text NOT NULL,actor_id uuid REFERENCES public.profiles(id),reason text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.session_attendance_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_history_read ON public.session_attendance_history FOR SELECT USING(EXISTS(
 SELECT 1 FROM session_attendance a JOIN training_sessions s ON s.id=a.session_id WHERE a.id=attendance_id AND
 (a.learner_id=auth.uid() AND app_is_active_user() OR app_can_review_course(s.course_id))));
GRANT SELECT ON public.session_attendance_history TO authenticated;
GRANT ALL ON public.session_attendance_history TO service_role;
CREATE FUNCTION public.log_session_attendance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
  IF NEW.status='Học bù' AND TG_OP='UPDATE' THEN NEW.original_status:=coalesce(OLD.original_status,OLD.status); END IF;
  INSERT INTO session_attendance_history(attendance_id,before_status,after_status,actor_id,reason)
  VALUES(NEW.id,CASE WHEN TG_OP='UPDATE' THEN OLD.status END,NEW.status,auth.uid(),NEW.note);
 END IF;RETURN NEW;
END $$;
-- AFTER insert is required for the history's FK; original status is set by review RPC below.
CREATE TRIGGER log_session_history AFTER INSERT OR UPDATE ON public.session_attendance FOR EACH ROW EXECUTE FUNCTION log_session_attendance();

CREATE FUNCTION public.rpc_review_makeup(p_id uuid,p_status text,p_reason text) RETURNS public.makeup_links
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE link makeup_links; a session_attendance; s training_sessions;
BEGIN
 SELECT * INTO link FROM makeup_links WHERE id=p_id FOR UPDATE;
 SELECT * INTO a FROM session_attendance WHERE id=link.missed_attendance_id FOR UPDATE;
 SELECT * INTO s FROM training_sessions WHERE id=a.session_id;
 IF link.id IS NULL OR NOT app_can_review_course(s.course_id) OR a.learner_id=auth.uid() THEN RAISE EXCEPTION 'Không có quyền duyệt học bù'; END IF;
 IF p_status NOT IN ('Đã duyệt','Yêu cầu sửa') OR length(btrim(coalesce(p_reason,'')))<2 THEN RAISE EXCEPTION 'Cần kết luận và lý do'; END IF;
 IF a.status NOT IN ('Vắng','Có phép','Học bù') THEN RAISE EXCEPTION 'Buổi gốc không thuộc diện học bù'; END IF;
 IF link.makeup_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM training_sessions WHERE id=link.makeup_session_id AND course_id=s.course_id AND id<>s.id) THEN RAISE EXCEPTION 'Buổi học bù phải khác buổi gốc và cùng khóa'; END IF;
 IF btrim(link.evidence_note)='' THEN RAISE EXCEPTION 'Thiếu minh chứng'; END IF;
 UPDATE makeup_links SET status=p_status,reviewed_by=auth.uid(),reviewed_at=now(),review_reason=p_reason WHERE id=p_id RETURNING * INTO link;
 IF p_status='Đã duyệt' THEN UPDATE session_attendance SET original_status=coalesce(original_status,status),status='Học bù',verified_by=auth.uid(),verified_at=now(),note=note||E'\nHọc bù: '||p_reason WHERE id=a.id;
 ELSIF a.status='Học bù' THEN UPDATE session_attendance SET status=coalesce(original_status,'Vắng'),verified_by=auth.uid(),verified_at=now(),note=note||E'\nMở lại học bù: '||p_reason WHERE id=a.id;
 END IF;RETURN link;
END $$;
REVOKE ALL ON FUNCTION public.rpc_review_makeup(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_review_makeup(uuid,text,text) TO authenticated,service_role;
REVOKE UPDATE ON public.makeup_links FROM authenticated;
CREATE FUNCTION public.guard_makeup_request() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a session_attendance; c uuid;
BEGIN
 IF auth.role()='service_role' OR current_user='postgres' AND auth.uid() IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO a FROM session_attendance WHERE id=NEW.missed_attendance_id;
 SELECT course_id INTO c FROM training_sessions WHERE id=a.session_id;
 IF a.learner_id<>auth.uid() OR NOT app_can_access_course(c) OR a.status NOT IN ('Vắng','Có phép') OR NEW.status<>'Đã gửi' OR NEW.reviewed_by IS NOT NULL THEN RAISE EXCEPTION 'Không thể tự duyệt hoặc tạo học bù ngoài phạm vi'; END IF;
 IF NEW.makeup_session_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM training_sessions WHERE id=NEW.makeup_session_id AND course_id=c AND id<>a.session_id) THEN RAISE EXCEPTION 'Buổi học bù sai khóa hoặc trùng buổi gốc'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_makeup_request BEFORE INSERT ON public.makeup_links FOR EACH ROW EXECUTE FUNCTION guard_makeup_request();
