-- Daily attendance belongs to an active learner account. Historical intake
-- references are retained, while new records and schedule requests stand alone.
ALTER TABLE public.attendance_records ALTER COLUMN intake_id DROP NOT NULL;
ALTER TABLE public.work_schedule_requests ALTER COLUMN membership_id DROP NOT NULL, ALTER COLUMN intake_id DROP NOT NULL;
ALTER TABLE public.work_day_exceptions ALTER COLUMN membership_id DROP NOT NULL, ALTER COLUMN intake_id DROP NOT NULL;

CREATE FUNCTION public.app_can_review_account_attendance(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.app_has_live_session() AND public.app_is_active_user() AND
    (public.app_is_admin() OR (
      public.app_current_role() = 'mentor' AND p_user <> auth.uid() AND EXISTS (
        SELECT 1 FROM public.intake_memberships m
        WHERE m.user_id = p_user AND m.status = 'Đang tham gia'
          AND public.app_is_assigned_mentor(m.intake_id)
      )
    ))
$$;
REVOKE ALL ON FUNCTION public.app_can_review_account_attendance(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.app_can_review_account_attendance(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.app_valid_work_period(p_user uuid, p_intake uuid, p_date date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_date IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.role = 'learner'
      AND p.account_status = 'active' AND p.archived_at IS NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.app_is_scheduled_workday(p_user_id uuid, p_intake_id uuid, p_date date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.work_day_exceptions e WHERE e.learner_id = p_user_id
      AND e.work_date = p_date AND e.status = 'approved') THEN true
    WHEN EXISTS (SELECT 1 FROM public.calendar_holidays h WHERE p_date BETWEEN h.starts_on AND h.ends_on) THEN false
    ELSE extract(isodow FROM p_date)::integer = ANY(coalesce((
      SELECT w.weekdays FROM public.work_schedule_requests w
      WHERE w.learner_id = p_user_id AND w.status = 'approved' AND w.approved_from <= p_date
      ORDER BY w.approved_from DESC, w.reviewed_at DESC, w.id DESC LIMIT 1
    ), ARRAY[1,2,3,4,5]))
  END
$$;

CREATE OR REPLACE FUNCTION public.guard_attendance_workday()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.app_valid_work_period(NEW.user_id, NULL, NEW.work_date) THEN
    RAISE EXCEPTION 'Chỉ tài khoản học viên đang hoạt động được chấm công';
  END IF;
  IF NEW.work_date > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN
    RAISE EXCEPTION 'Không tạo công trong tương lai';
  END IF;
  IF NOT public.app_is_scheduled_workday(NEW.user_id, NULL, NEW.work_date) THEN
    RAISE EXCEPTION 'Ngày này không thuộc lịch đi làm hoặc là ngày nghỉ; cần ngoại lệ theo ngày được duyệt';
  END IF;
  RETURN NEW;
END $$;

-- Preserve the existing idempotency, clock timing, notifications and audit.
DO $migration$
DECLARE definition text; old_query text;
BEGIN
  definition := replace(pg_get_functiondef('public.internal_clock_in()'::regprocedure),chr(13),'');
  old_query := $query$  SELECT im.*, pv.config INTO v_membership
  FROM public.intake_memberships im
  JOIN public.program_versions pv ON pv.id = im.program_version_id
  WHERE im.user_id = v_uid AND im.is_current = TRUE AND im.status = 'Đang tham gia'
  LIMIT 1;

  IF v_membership IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa có hồ sơ đợt thực tập đang tham gia.';
  END IF;$query$;
  IF strpos(definition, old_query) = 0 THEN RAISE EXCEPTION 'Unexpected internal clock-in definition'; END IF;
  EXECUTE replace(definition, old_query,
    'SELECT NULL::uuid AS intake_id, ''{}''::jsonb AS config INTO v_membership;');

  definition := replace(pg_get_functiondef('public.rpc_clock_in()'::regprocedure),chr(13),'');
  IF strpos(definition, 'IF NOT app_is_active_user() THEN') = 0 THEN RAISE EXCEPTION 'Unexpected clock-in guard'; END IF;
  EXECUTE replace(definition, 'IF NOT app_is_active_user() THEN',
    'IF NOT app_has_live_session() OR NOT app_is_active_user() OR app_current_role()<>''learner'' THEN');

  definition := replace(pg_get_functiondef('public.internal_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text)'::regprocedure),chr(13),'');
  IF strpos(definition, 'public.app_is_admin() OR public.app_is_assigned_mentor(v_rec.intake_id)') = 0 THEN
    RAISE EXCEPTION 'Unexpected verification scope';
  END IF;
  EXECUTE replace(definition, 'public.app_is_admin() OR public.app_is_assigned_mentor(v_rec.intake_id)',
    'public.app_can_review_account_attendance(v_rec.user_id)');

  definition := replace(pg_get_functiondef('public.rpc_manual_attendance(uuid,date,text,text,text,text)'::regprocedure),chr(13),'');
  old_query := $query$ SELECT * INTO m FROM intake_memberships WHERE user_id=p_user_id AND internship_start_date<=p_work_date AND (end_date IS NULL OR end_date>=p_work_date) ORDER BY is_current DESC,created_at DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không có hồ sơ thực tập phù hợp ngày công'; END IF;$query$;
  IF strpos(definition, old_query) = 0 THEN RAISE EXCEPTION 'Unexpected manual clock definition'; END IF;
  definition := replace(definition, old_query, '');
  definition := replace(definition,
    'SELECT coalesce(config->''attendance'',''{}''::jsonb)||coalesce((SELECT value FROM system_settings WHERE key=''attendance_shift''),''{}''::jsonb) INTO cfg FROM program_versions WHERE id=m.program_version_id;',
    'SELECT coalesce(value,''{}''::jsonb) INTO cfg FROM system_settings WHERE key=''attendance_shift'';');
  EXECUTE definition;

  definition := replace(pg_get_functiondef('public.rpc_transfer_membership(uuid,integer,uuid,jsonb)'::regprocedure),chr(13),'');
  old_query := $query$ IF EXISTS(SELECT 1 FROM attendance_records WHERE user_id=old.user_id AND NOT archived AND self_clock_out IS NULL) THEN RAISE EXCEPTION 'Phải kết thúc ca đang mở trước khi chuyển đợt'; END IF;$query$;
  IF strpos(definition, old_query) = 0 THEN RAISE EXCEPTION 'Unexpected membership transfer definition'; END IF;
  EXECUTE replace(definition, old_query, '');
END $migration$;

ALTER POLICY ssi_select ON public.attendance_records
  USING (public.app_is_active_user() AND (user_id = auth.uid() OR public.app_can_review_account_attendance(user_id)));
ALTER POLICY ssi_select ON public.work_schedule_requests
  USING (public.app_is_active_user() AND (learner_id = auth.uid() OR public.app_can_review_account_attendance(learner_id)));
ALTER POLICY ssi_select ON public.work_day_exceptions
  USING (public.app_is_active_user() AND (learner_id = auth.uid() OR public.app_can_review_account_attendance(learner_id)));

CREATE OR REPLACE FUNCTION public.rpc_request_work_schedule(
  p_membership_id uuid, p_weekdays integer[], p_effective_from date, p_note text DEFAULT ''
) RETURNS public.work_schedule_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.work_schedule_requests; recipient uuid;
BEGIN
  IF NOT public.app_has_live_session() OR NOT public.app_is_active_user() OR public.app_current_role() <> 'learner' THEN
    RAISE EXCEPTION 'FORBIDDEN: Chỉ học viên đang hoạt động được đăng ký lịch';
  END IF;
  IF p_effective_from IS NULL OR p_effective_from < (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN
    RAISE EXCEPTION 'Ngày bắt đầu phải từ hôm nay';
  END IF;
  IF p_weekdays IS NULL OR cardinality(p_weekdays) NOT BETWEEN 1 AND 7 OR NOT p_weekdays <@ ARRAY[1,2,3,4,5,6,7]
    OR array_position(p_weekdays,NULL) IS NOT NULL
    OR cardinality(p_weekdays) <> (SELECT count(DISTINCT day) FROM unnest(p_weekdays) day) THEN
    RAISE EXCEPTION 'Chọn các thứ hợp lệ, không trùng';
  END IF;
  IF p_note IS NULL OR length(p_note) > 1000 THEN RAISE EXCEPTION 'Ghi chú tối đa 1000 ký tự'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('account-work-schedule:' || auth.uid()::text, 0));
  IF EXISTS (SELECT 1 FROM public.work_schedule_requests w WHERE w.learner_id = auth.uid() AND w.status = 'pending') THEN
    RAISE EXCEPTION 'CONFLICT: Bạn đang có lịch chờ duyệt; hãy rút đề xuất trước khi gửi lại';
  END IF;
  INSERT INTO public.work_schedule_requests(learner_id,weekdays,effective_from,note)
    VALUES(auth.uid(),ARRAY(SELECT day FROM unnest(p_weekdays) day ORDER BY day),p_effective_from,trim(p_note))
    RETURNING * INTO result;
  FOR recipient IN SELECT p.id FROM public.profiles p WHERE p.role='admin' AND p.account_status='active' AND p.archived_at IS NULL
  UNION SELECT im.mentor_id FROM public.intake_mentors im JOIN public.intake_memberships m ON m.intake_id=im.intake_id
    JOIN public.profiles p ON p.id=im.mentor_id WHERE m.user_id=auth.uid() AND m.status='Đang tham gia'
    AND im.is_active AND p.account_status='active' AND p.archived_at IS NULL AND p.role='mentor'
  LOOP
    INSERT INTO public.notifications(recipient_id,target_space,event_key,title,detail,link_path)
      VALUES(recipient,'admin','work-schedule:'||result.id||':pending','Lịch đi làm mới chờ duyệt',
        'Đề xuất từ '||result.effective_from,'/quan-tri/cham-cong');
  END LOOP;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_review_work_schedule(
  p_id uuid, p_expected_revision integer, p_decision text, p_review_note text DEFAULT ''
) RETURNS public.work_schedule_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.work_schedule_requests; apply_from date;
BEGIN
  SELECT * INTO result FROM public.work_schedule_requests WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR result.learner_id=auth.uid() OR NOT public.app_can_review_account_attendance(result.learner_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Không có quyền duyệt lịch này';
  END IF;
  IF result.status<>'pending' OR result.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'CONFLICT: Đề xuất đã được xử lý';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR p_review_note IS NULL OR length(p_review_note)>1000
    OR (p_decision='rejected' AND length(trim(p_review_note))<3) THEN RAISE EXCEPTION 'Quyết định hoặc ghi chú không hợp lệ'; END IF;
  IF p_decision='approved' THEN
    IF NOT public.app_valid_work_period(result.learner_id,NULL,result.effective_from) THEN
      RAISE EXCEPTION 'Tài khoản học viên không còn hoạt động';
    END IF;
    apply_from := greatest(result.effective_from,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date);
  END IF;
  UPDATE public.work_schedule_requests SET status=p_decision,approved_from=apply_from,reviewed_by=auth.uid(),
    reviewed_at=now(),review_note=trim(p_review_note),revision=revision+1 WHERE id=p_id RETURNING * INTO result;
  INSERT INTO public.notifications(recipient_id,target_space,event_key,title,detail,link_path)
    VALUES(result.learner_id,'learner','work-schedule:'||result.id||':'||p_decision,
      CASE WHEN p_decision='approved' THEN 'Lịch đi làm đã được duyệt' ELSE 'Lịch đi làm chưa được chấp thuận' END,
      result.review_note,'/hoc-vien/cham-cong');
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
    VALUES(auth.uid(),'REVIEW_WORK_SCHEDULE','work_schedule_request',result.id,to_jsonb(result),result.review_note);
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_request_work_exception(p_membership_id uuid,p_date date,p_reason text)
RETURNS public.work_day_exceptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.work_day_exceptions; recipient uuid;
BEGIN
  IF NOT public.app_has_live_session() OR NOT public.app_is_active_user() OR public.app_current_role()<>'learner' THEN
    RAISE EXCEPTION 'FORBIDDEN: Chỉ học viên được đề xuất ngoại lệ';
  END IF;
  IF p_date IS NULL OR p_date<(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN RAISE EXCEPTION 'Chọn ngày từ hôm nay'; END IF;
  IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Cần lý do từ 5 đến 1000 ký tự'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('account-work-exception:'||auth.uid()::text||':'||p_date,0));
  IF EXISTS(SELECT 1 FROM public.work_day_exceptions e WHERE e.learner_id=auth.uid() AND e.work_date=p_date AND e.status IN ('pending','approved')) THEN
    RAISE EXCEPTION 'CONFLICT: Ngày này đã có đề xuất chờ duyệt hoặc đã duyệt';
  END IF;
  INSERT INTO public.work_day_exceptions(learner_id,work_date,reason)
    VALUES(auth.uid(),p_date,trim(p_reason)) RETURNING * INTO result;
  FOR recipient IN SELECT p.id FROM public.profiles p WHERE p.role='admin' AND p.account_status='active' AND p.archived_at IS NULL
  UNION SELECT im.mentor_id FROM public.intake_mentors im JOIN public.intake_memberships m ON m.intake_id=im.intake_id
    JOIN public.profiles p ON p.id=im.mentor_id WHERE m.user_id=auth.uid() AND m.status='Đang tham gia'
    AND im.is_active AND p.account_status='active' AND p.archived_at IS NULL AND p.role='mentor'
  LOOP
    INSERT INTO public.notifications(recipient_id,target_space,event_key,title,detail,link_path)
      VALUES(recipient,'admin','work-exception:'||result.id||':pending','Ngoại lệ đi làm chờ duyệt',
        result.work_date||' · '||result.reason,'/quan-tri/cham-cong');
  END LOOP;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_decide_work_exception(
  p_id uuid,p_expected_revision integer,p_status text,p_note text DEFAULT ''
) RETURNS public.work_day_exceptions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.work_day_exceptions;
BEGIN
  IF NOT public.app_has_live_session() OR NOT public.app_is_active_user() THEN RAISE EXCEPTION 'FORBIDDEN: Phiên không hợp lệ'; END IF;
  SELECT * INTO result FROM public.work_day_exceptions WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đề xuất'; END IF;
  IF p_status='withdrawn' THEN
    IF result.learner_id<>auth.uid() OR public.app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Không có quyền rút'; END IF;
  ELSIF result.learner_id=auth.uid() OR NOT public.app_can_review_account_attendance(result.learner_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Không có quyền duyệt ngoại lệ';
  END IF;
  IF result.status<>'pending' OR result.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'CONFLICT: Đề xuất đã được xử lý'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('approved','rejected','withdrawn') OR p_note IS NULL OR length(p_note)>1000
    OR (p_status='rejected' AND length(trim(p_note))<3) THEN RAISE EXCEPTION 'Quyết định không hợp lệ'; END IF;
  IF p_status='approved' AND (result.work_date<(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    OR NOT public.app_valid_work_period(result.learner_id,NULL,result.work_date)) THEN RAISE EXCEPTION 'Không duyệt ngược ngày hoặc tài khoản đã khóa'; END IF;
  UPDATE public.work_day_exceptions SET status=p_status,
    reviewed_by=CASE WHEN p_status<>'withdrawn' THEN auth.uid() END,
    reviewed_at=now(),review_note=trim(p_note),revision=revision+1 WHERE id=p_id RETURNING * INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
    VALUES(auth.uid(),'DECIDE_WORK_EXCEPTION','work_day_exception',p_id,to_jsonb(result),coalesce(nullif(result.review_note,''),result.reason));
  IF p_status<>'withdrawn' THEN
    INSERT INTO public.notifications(recipient_id,target_space,event_key,title,detail,link_path)
      VALUES(result.learner_id,'learner','work-exception:'||p_id||':'||p_status,
        CASE WHEN p_status='approved' THEN 'Ngoại lệ đi làm đã được duyệt' ELSE 'Ngoại lệ đi làm bị từ chối' END,
        result.review_note,'/hoc-vien/cham-cong');
  END IF;
  RETURN result;
END $$;

DO $migration$
DECLARE definition text;
BEGIN
  definition:= replace(pg_get_functiondef('public.rpc_performance_dashboard(date,date,uuid,uuid,uuid,uuid,text,integer,integer)'::regprocedure),chr(13),'');
  IF strpos(definition,'m.user_id=p.id AND m.intake_id=a.intake_id')=0 THEN RAISE EXCEPTION 'Unexpected dashboard attendance query'; END IF;
  definition:=replace(definition,'m.user_id=p.id AND m.intake_id=a.intake_id','m.user_id=p.id');
  definition:=replace(definition,'m.id=w.membership_id','m.user_id=w.learner_id');
  EXECUTE definition;
END $migration$;
