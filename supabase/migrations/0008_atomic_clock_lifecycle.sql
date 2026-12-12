ALTER FUNCTION public.rpc_clock_in() RENAME TO internal_clock_in;
ALTER FUNCTION public.rpc_clock_out() RENAME TO internal_clock_out;
ALTER FUNCTION public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text) RENAME TO internal_verify_attendance;
REVOKE ALL ON FUNCTION public.internal_clock_in(),public.internal_clock_out(),public.internal_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.rpc_clock_in() RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.attendance_records; BEGIN
 IF NOT app_is_active_user() THEN RAISE EXCEPTION 'Tài khoản không hoạt động'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('clock:'||auth.uid()::text,0));
 SELECT * INTO r FROM attendance_records WHERE user_id=auth.uid() AND work_date=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND NOT archived;
 IF FOUND THEN RETURN r; END IF;
 IF EXISTS(SELECT 1 FROM attendance_records WHERE user_id=auth.uid() AND NOT archived AND self_clock_out IS NULL) THEN RAISE EXCEPTION 'Ca trước chưa kết thúc; cần quản trị đối soát trước khi mở ca mới'; END IF;
 RETURN internal_clock_in();
END $$;
CREATE FUNCTION public.rpc_clock_out() RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.attendance_records; BEGIN
 IF NOT app_is_active_user() THEN RAISE EXCEPTION 'Tài khoản không hoạt động'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('clock:'||auth.uid()::text,0));
 SELECT * INTO r FROM attendance_records WHERE user_id=auth.uid() AND work_date=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND NOT archived;
 IF FOUND AND r.self_clock_out IS NOT NULL THEN RETURN r; END IF;
 RETURN internal_clock_out();
END $$;
CREATE FUNCTION public.rpc_verify_attendance(p_record_id uuid,p_expected_revision integer,p_check_in_status text,p_check_out_status text,p_conclusion_mode text,p_late_minutes_override integer,p_verified_in text,p_verified_out text,p_evidence text,p_reason text)
RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.attendance_records; BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị viên được xác nhận công'; END IF;
 SELECT * INTO r FROM attendance_records WHERE id=p_record_id FOR UPDATE;
 IF NOT FOUND OR r.archived THEN RAISE EXCEPTION 'Bản ghi không hoạt động'; END IF;
 IF length(trim(coalesce(p_reason,'')))<3 OR length(trim(coalesce(p_evidence,'')))<3 THEN RAISE EXCEPTION 'Cần lý do và căn cứ đối soát'; END IF;
 IF p_check_out_status='Đã xác nhận' AND r.self_clock_out IS NULL THEN RAISE EXCEPTION 'Người học chưa checkout; cần bổ sung giờ khai qua quy trình điều chỉnh'; END IF;
 IF (p_verified_in IS NOT NULL AND p_verified_in<>'' AND p_verified_in!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') OR (p_verified_out IS NOT NULL AND p_verified_out<>'' AND p_verified_out!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN RAISE EXCEPTION 'Giờ cần đúng HH:mm'; END IF;
 RETURN internal_verify_attendance(p_record_id,p_expected_revision,p_check_in_status,p_check_out_status,p_conclusion_mode,p_late_minutes_override,p_verified_in,p_verified_out,p_evidence,p_reason);
END $$;

CREATE FUNCTION public.rpc_archive_attendance(p_record_id uuid,p_expected_revision integer,p_archived boolean,p_reason text) RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.attendance_records; before_row jsonb; BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Không có quyền quản trị công'; END IF;
 SELECT * INTO r FROM attendance_records WHERE id=p_record_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy công'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('clock:'||r.user_id::text,0));
 SELECT * INTO r FROM attendance_records WHERE id=p_record_id FOR UPDATE;
 IF r.user_id=auth.uid() THEN RAISE EXCEPTION 'Không được tự xử lý công của mình'; END IF;
 IF r.revision<>p_expected_revision THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 IF length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Cần lý do'; END IF;
 IF NOT p_archived AND EXISTS(SELECT 1 FROM attendance_records WHERE user_id=r.user_id AND work_date=r.work_date AND NOT archived AND id<>r.id) THEN RAISE EXCEPTION 'Đã có bản ghi mới, không thể khôi phục đè'; END IF;
 before_row:=to_jsonb(r);
 UPDATE attendance_records SET archived=p_archived,archived_at=CASE WHEN p_archived THEN now() END,archived_by=CASE WHEN p_archived THEN auth.uid() END,
 verified_clock_in=NULL,verified_clock_out=NULL,check_in_status=CASE WHEN self_clock_in IS NULL THEN 'Chưa bấm' ELSE 'Chờ duyệt' END,
 check_out_status=CASE WHEN self_clock_out IS NULL THEN 'Chưa bấm' ELSE 'Chờ duyệt' END,check_in_verified_by=NULL,check_in_verified_at=NULL,check_out_verified_by=NULL,check_out_verified_at=NULL,
 conclusion='Chưa xác nhận',revision=revision+1,updated_at=now() WHERE id=r.id RETURNING * INTO r;
 INSERT INTO attendance_audit_logs(attendance_id,actor_id,actor_name,action,before_state,after_state,reason)
 SELECT r.id,auth.uid(),full_name,CASE WHEN p_archived THEN 'Lưu trữ' ELSE 'Khôi phục, cần duyệt lại' END,before_row::text,to_jsonb(r)::text,p_reason FROM profiles WHERE id=auth.uid();
 RETURN r;
END $$;

CREATE FUNCTION public.rpc_correct_attendance(p_record_id uuid,p_expected_revision integer,p_clock_in text,p_clock_out text,p_reason text) RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.attendance_records; before_row jsonb; local_today date:=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; local_time text:=to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh','HH24:MI'); BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Không có quyền điều chỉnh'; END IF;
 SELECT * INTO r FROM attendance_records WHERE id=p_record_id FOR UPDATE;
 IF NOT FOUND OR r.archived OR r.user_id=auth.uid() THEN RAISE EXCEPTION 'Không được xử lý bản ghi này'; END IF;
 IF r.revision<>p_expected_revision THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 IF length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Bắt buộc có lý do'; END IF;
 IF p_clock_in!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' OR (p_clock_out IS NOT NULL AND p_clock_out!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN RAISE EXCEPTION 'Giờ không hợp lệ'; END IF;
 IF p_clock_out IS NOT NULL AND p_clock_out<p_clock_in THEN RAISE EXCEPTION 'Giờ ra trước giờ vào'; END IF;
 IF r.work_date>local_today OR (r.work_date=local_today AND (p_clock_in>local_time OR p_clock_out>local_time)) THEN RAISE EXCEPTION 'Không ghi giờ tương lai'; END IF;
 before_row:=to_jsonb(r);
 UPDATE attendance_records SET self_clock_in=p_clock_in,self_clock_out=p_clock_out,verified_clock_in=NULL,verified_clock_out=NULL,
 check_in_status='Chờ duyệt',check_out_status=CASE WHEN p_clock_out IS NULL THEN 'Chưa bấm' ELSE 'Chờ duyệt' END,check_in_verified_by=NULL,check_in_verified_at=NULL,check_out_verified_by=NULL,check_out_verified_at=NULL,
 conclusion='Chưa xác nhận',revision=revision+1,updated_at=now() WHERE id=r.id RETURNING * INTO r;
 INSERT INTO attendance_audit_logs(attendance_id,actor_id,actor_name,action,before_state,after_state,reason)
 SELECT r.id,auth.uid(),full_name,'Điều chỉnh bản khai, cần duyệt lại',before_row::text,to_jsonb(r)::text,p_reason FROM profiles WHERE id=auth.uid();
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.rpc_clock_in(),public.rpc_clock_out(),public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text),public.rpc_archive_attendance(uuid,integer,boolean,text),public.rpc_correct_attendance(uuid,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_clock_in(),public.rpc_clock_out(),public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text),public.rpc_archive_attendance(uuid,integer,boolean,text),public.rpc_correct_attendance(uuid,integer,text,text,text) TO authenticated,service_role;
