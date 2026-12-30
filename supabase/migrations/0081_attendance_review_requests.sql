-- A new adjustment invalidates any review form opened before it arrived.
CREATE FUNCTION public.attendance_request_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.attendance_records
     SET revision = revision + 1, updated_at = now()
   WHERE id = NEW.attendance_id AND user_id = NEW.requester_id AND NOT archived;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy ngày công đang hoạt động';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.attendance_request_revision() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER attendance_request_revision
  AFTER INSERT ON public.attendance_correction_requests
  FOR EACH ROW EXECUTE FUNCTION public.attendance_request_revision();

-- rpc_verify_attendance writes the conclusion mode even when the mode is unchanged.
-- Clock-out, direct edits and archive/restore do not constitute review decisions.
CREATE FUNCTION public.attendance_finish_requests() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.attendance_correction_requests AS r
     SET status = CASE WHEN (r.requested_in IS NOT NULL AND NEW.check_in_status = 'Từ chối')
                         OR (r.requested_out IS NOT NULL AND NEW.check_out_status = 'Từ chối')
                       THEN 'Từ chối' ELSE 'Đã xử lý' END,
         handled_by = auth.uid(), handled_at = now()
   WHERE r.attendance_id = NEW.id AND r.requester_id = NEW.user_id AND r.status = 'Chờ xử lý'
     AND ((r.requested_in IS NOT NULL AND NEW.check_in_status = 'Từ chối')
       OR (r.requested_out IS NOT NULL AND NEW.check_out_status = 'Từ chối')
       OR ((r.requested_in IS NULL OR NEW.check_in_status = 'Đã xác nhận')
       AND (r.requested_out IS NULL OR NEW.check_out_status = 'Đã xác nhận')));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.attendance_finish_requests() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER attendance_finish_requests
  AFTER UPDATE OF check_in_conclusion_mode ON public.attendance_records
  FOR EACH ROW WHEN (NOT NEW.archived AND NEW.evidence <> '')
  EXECUTE FUNCTION public.attendance_finish_requests();
