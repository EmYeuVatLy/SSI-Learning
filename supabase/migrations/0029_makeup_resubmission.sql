CREATE FUNCTION public.rpc_request_makeup(p_attendance uuid,p_session uuid,p_note text) RETURNS public.makeup_links
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a session_attendance; course uuid; link makeup_links;
BEGIN
 SELECT * INTO a FROM session_attendance WHERE id=p_attendance FOR UPDATE;
 SELECT course_id INTO course FROM training_sessions WHERE id=a.session_id;
 IF a.id IS NULL OR a.learner_id<>auth.uid() OR NOT app_can_access_course(course) OR a.status NOT IN ('Vắng','Có phép') THEN RAISE EXCEPTION 'Không có quyền gửi học bù'; END IF;
 IF length(btrim(coalesce(p_note,'')))<3 THEN RAISE EXCEPTION 'Cần minh chứng'; END IF;
 IF p_session IS NOT NULL AND NOT EXISTS(SELECT 1 FROM training_sessions WHERE id=p_session AND course_id=course AND id<>a.session_id) THEN RAISE EXCEPTION 'Buổi học bù phải cùng khóa và khác buổi gốc'; END IF;
 SELECT * INTO link FROM makeup_links WHERE missed_attendance_id=a.id FOR UPDATE;
 IF link.id IS NOT NULL AND link.status<>'Yêu cầu sửa' THEN RAISE EXCEPTION 'Yêu cầu đã gửi hoặc đã được duyệt'; END IF;
 INSERT INTO makeup_links(missed_attendance_id,makeup_session_id,evidence_note) VALUES(a.id,p_session,p_note)
 ON CONFLICT(missed_attendance_id) DO UPDATE SET makeup_session_id=excluded.makeup_session_id,evidence_note=excluded.evidence_note,
 status='Đã gửi',reviewed_by=NULL,reviewed_at=NULL,review_reason='' RETURNING * INTO link;
 RETURN link;
END $$;
REVOKE ALL ON FUNCTION public.rpc_request_makeup(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_makeup(uuid,uuid,text) TO authenticated,service_role;
REVOKE INSERT ON public.makeup_links FROM authenticated;
