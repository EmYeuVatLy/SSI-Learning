-- One transaction, locked in a stable order. The caller cannot supply clock times.
CREATE FUNCTION public.rpc_verify_attendance_bulk(p_records jsonb, p_evidence text, p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item record;
  r public.attendance_records;
  result public.attendance_records;
  reviewer uuid := auth.uid();
  reviewer_name text;
  local_now timestamp := timezone('Asia/Ho_Chi_Minh', now());
  n integer := 0;
BEGIN
  IF public.app_has_live_session() IS NOT TRUE OR public.app_current_role() NOT IN ('admin','mentor') THEN
    RAISE EXCEPTION 'Không có quyền xác nhận công.' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_records) IS DISTINCT FROM 'array' OR jsonb_array_length(p_records)=0
     OR length(trim(coalesce(p_reason,'')))<3 OR length(trim(coalesce(p_evidence,'')))<3 THEN
    RAISE EXCEPTION 'Cần chọn bản ghi và nhập đầy đủ căn cứ, lý do.';
  END IF;
  SELECT full_name INTO reviewer_name FROM public.profiles WHERE id=reviewer;
  FOR item IN SELECT id,revision FROM jsonb_to_recordset(p_records) AS x(id uuid, revision int) ORDER BY id LOOP
    SELECT * INTO r FROM public.attendance_records WHERE id=item.id FOR UPDATE;
    IF NOT FOUND OR r.user_id=reviewer OR public.app_can_review_account_attendance(r.user_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Có bản ghi ngoài phạm vi được phép xác nhận.' USING ERRCODE='42501';
    END IF;
    IF r.archived OR r.revision IS DISTINCT FROM item.revision OR EXISTS (
      SELECT 1 FROM public.attendance_correction_requests WHERE attendance_id=r.id AND status='Chờ xử lý'
    ) THEN
      RAISE EXCEPTION 'Bản ghi đã thay đổi hoặc có đề nghị điều chỉnh. Vui lòng tải lại và chọn lại.' USING ERRCODE='40001';
    END IF;
    IF r.check_in_status='Chờ duyệt' AND r.self_clock_in IS NOT NULL AND (
       (r.check_out_status='Chưa bấm' AND r.self_clock_out IS NULL) OR
       (r.check_out_status='Chờ duyệt' AND r.self_clock_out IS NOT NULL)
    ) THEN
      result := public.rpc_verify_attendance(r.id,r.revision,'Đã xác nhận',
        CASE WHEN r.self_clock_out IS NULL THEN 'Chưa bấm' ELSE 'Đã xác nhận' END,
        'schedule',0,r.self_clock_in,r.self_clock_out,p_evidence,p_reason);
    ELSIF r.check_in_status='Đã xác nhận' AND r.verified_clock_in IS NOT NULL
      AND r.check_out_status='Chờ duyệt' AND r.self_clock_out IS NOT NULL THEN
      -- Re-verifying the entire record would overwrite the first reviewer's decision and timestamp.
      IF r.self_clock_out !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR r.self_clock_out::time < r.verified_clock_in::time
         OR r.work_date + r.self_clock_out::time > local_now THEN
        RAISE EXCEPTION 'Giờ ra không hợp lệ. Vui lòng xem lại từng bản ghi.';
      END IF;
      UPDATE public.attendance_records SET
        verified_clock_out=r.self_clock_out, check_out_status='Đã xác nhận',
        check_out_verified_by=reviewer, check_out_verified_at=now(),
        evidence=p_evidence, decision_reason=p_reason, revision=r.revision+1, updated_at=now()
      WHERE id=r.id RETURNING * INTO result;
      INSERT INTO public.attendance_audit_logs(attendance_id,actor_id,actor_name,action,before_state,after_state,reason)
      VALUES(r.id,reviewer,reviewer_name,'Xác nhận giờ ra hàng loạt','Chờ duyệt','Đã xác nhận giờ ra '||r.self_clock_out,
             p_reason||' [Căn cứ: '||p_evidence||']');
    ELSE
      RAISE EXCEPTION 'Có bản ghi không còn đủ điều kiện duyệt hàng loạt.' USING ERRCODE='40001';
    END IF;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
    VALUES(reviewer,'VERIFY_ATTENDANCE','attendance_record',r.id::text,to_jsonb(r),to_jsonb(result),p_reason);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.rpc_verify_attendance_bulk(jsonb,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_attendance_bulk(jsonb,text,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
