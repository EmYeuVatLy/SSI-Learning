-- SSI Training Fullstack — Migration 0003: Transactional RPCs (Atomic Enroll, VN Clock, Optimistic Verify, Quiz Grading)

-- ============================================================
-- 1. ATOMIC BULK ENROLLMENT (All-or-nothing, prevents duplicates)
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_bulk_enroll_course(
  p_course_id UUID,
  p_user_ids UUID[]
)
RETURNS TABLE(enrolled_count INTEGER)
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_intake_id UUID;
  v_uid UUID;
  v_membership_id UUID;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.app_is_admin() THEN
    RAISE EXCEPTION 'Chỉ quản trị viên được ghi danh hàng loạt.';
  END IF;

  SELECT intake_id INTO v_intake_id FROM public.courses WHERE id = p_course_id;
  IF v_intake_id IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy khóa học.';
  END IF;

  FOREACH v_uid IN ARRAY p_user_ids LOOP
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND role = 'learner' AND account_status = 'active') THEN
      RAISE EXCEPTION 'Tài khoản % không tồn tại hoặc đang bị khóa.', v_uid;
    END IF;

    SELECT id INTO v_membership_id
    FROM public.intake_memberships
    WHERE user_id = v_uid AND intake_id = v_intake_id
    LIMIT 1;

    INSERT INTO public.course_enrollments (course_id, user_id, membership_id, enrolled_by, status)
    VALUES (p_course_id, v_uid, v_membership_id, v_actor, 'active')
    ON CONFLICT (course_id, user_id) DO NOTHING;

    v_count := v_count + 1;
  END LOOP;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, after_data, reason)
  VALUES (v_actor, 'BULK_ENROLL', 'course', p_course_id::text, jsonb_build_object('user_ids', p_user_ids), 'Ghi danh hàng loạt nguyên khối');

  RETURN QUERY SELECT v_count;
END;
$$;

-- ============================================================
-- 2. VIETNAM-TIME CLOCK IN / CLOCK OUT WITH IDEMPOTENT ADMIN NOTIFICATIONS
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_clock_in()
RETURNS public.attendance_records
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vn_now TIMESTAMP := timezone('Asia/Ho_Chi_Minh', now());
  v_date DATE := v_vn_now::date;
  v_time TEXT := to_char(v_vn_now, 'HH24:MI');
  v_membership RECORD;
  v_config JSONB;
  v_shift_start TEXT := '08:00';
  v_shift_end TEXT := '17:00';
  v_late_threshold TEXT := '08:05';
  v_late_min INTEGER := 0;
  v_record public.attendance_records;
  v_user_name TEXT;
  v_admin RECORD;
BEGIN
  IF NOT public.app_is_active_user() THEN
    RAISE EXCEPTION 'Tài khoản đang bị khóa hoặc chưa kích hoạt.';
  END IF;

  SELECT full_name INTO v_user_name FROM public.profiles WHERE id = v_uid;

  SELECT im.*, pv.config INTO v_membership
  FROM public.intake_memberships im
  JOIN public.program_versions pv ON pv.id = im.program_version_id
  WHERE im.user_id = v_uid AND im.is_current = TRUE AND im.status = 'Đang tham gia'
  LIMIT 1;

  IF v_membership IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa có hồ sơ đợt thực tập đang tham gia.';
  END IF;

  v_config := v_membership.config -> 'attendance';
  IF v_config IS NOT NULL THEN
    v_shift_start := COALESCE(v_config ->> 'shiftStart', '08:00');
    v_shift_end := COALESCE(v_config ->> 'shiftEnd', '17:00');
    v_late_threshold := COALESCE(v_config ->> 'lateThreshold', '08:05');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_records WHERE user_id = v_uid AND work_date = v_date AND archived = FALSE) THEN
    RAISE EXCEPTION 'Hôm nay đã có bản ghi chấm công đang hoạt động. Không thể tạo trùng.';
  END IF;

  v_late_min := GREATEST(0, (EXTRACT(EPOCH FROM (v_time::time - v_late_threshold::time)) / 60)::INTEGER);

  INSERT INTO public.attendance_records (
    user_id, intake_id, work_date, shift_start, shift_end, late_threshold,
    self_clock_in, check_in_status, check_out_status, conclusion, late_minutes
  ) VALUES (
    v_uid, v_membership.intake_id, v_date, v_shift_start, v_shift_end, v_late_threshold,
    v_time, 'Chờ duyệt', 'Chưa bấm', 'Chưa xác nhận', v_late_min
  )
  RETURNING * INTO v_record;

  INSERT INTO public.attendance_audit_logs (attendance_id, actor_id, actor_name, action, before_state, after_state, reason)
  VALUES (v_record.id, v_uid, v_user_name, 'Tự khai Bắt đầu ca', 'Chưa có dữ liệu', 'Vào ca tự khai ' || v_time || ' (Chờ duyệt)', 'Người học bấm Bắt đầu ca');

  FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' AND account_status = 'active' LOOP
    INSERT INTO public.notifications (recipient_id, target_space, event_key, title, detail, link_path)
    VALUES (
      v_admin.id,
      'admin',
      'clock-in:' || v_record.id::text,
      v_user_name || ' vừa Bắt đầu ca (' || v_time || ')',
      CASE WHEN v_late_min > 0 THEN 'Trễ ' || v_late_min || ' phút so với ngưỡng ' || v_late_threshold || ' · Chờ xác nhận.' ELSE 'Đúng khung giờ · Chờ xác nhận.' END,
      '/quan-tri/cham-cong?record=' || v_record.id::text
    )
    ON CONFLICT (recipient_id, event_key) WHERE event_key IS NOT NULL DO NOTHING;
  END LOOP;

  RETURN v_record;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_clock_out()
RETURNS public.attendance_records
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_vn_now TIMESTAMP := timezone('Asia/Ho_Chi_Minh', now());
  v_date DATE := v_vn_now::date;
  v_time TEXT := to_char(v_vn_now, 'HH24:MI');
  v_record public.attendance_records;
  v_user_name TEXT;
  v_admin RECORD;
BEGIN
  IF NOT public.app_is_active_user() THEN
    RAISE EXCEPTION 'Tài khoản đang bị khóa hoặc chưa kích hoạt.';
  END IF;

  SELECT full_name INTO v_user_name FROM public.profiles WHERE id = v_uid;

  SELECT * INTO v_record
  FROM public.attendance_records
  WHERE user_id = v_uid AND work_date = v_date AND archived = FALSE
  FOR UPDATE;

  IF v_record IS NULL THEN
    RAISE EXCEPTION 'Bạn chưa bấm Bắt đầu ca hôm nay.';
  END IF;

  IF v_record.self_clock_out IS NOT NULL THEN
    RAISE EXCEPTION 'Bạn đã bấm Kết thúc ca hôm nay lúc %.', v_record.self_clock_out;
  END IF;

  UPDATE public.attendance_records
  SET self_clock_out = v_time,
      check_out_status = 'Chờ duyệt',
      revision = revision + 1,
      updated_at = timezone('utc', now())
  WHERE id = v_record.id
  RETURNING * INTO v_record;

  INSERT INTO public.attendance_audit_logs (attendance_id, actor_id, actor_name, action, before_state, after_state, reason)
  VALUES (v_record.id, v_uid, v_user_name, 'Tự khai Kết thúc ca', 'Chưa có giờ ra', 'Ra ca tự khai ' || v_time || ' (Chờ duyệt)', 'Người học bấm Kết thúc ca');

  FOR v_admin IN SELECT id FROM public.profiles WHERE role = 'admin' AND account_status = 'active' LOOP
    INSERT INTO public.notifications (recipient_id, target_space, event_key, title, detail, link_path)
    VALUES (
      v_admin.id,
      'admin',
      'clock-out:' || v_record.id::text,
      v_user_name || ' vừa Kết thúc ca (' || v_time || ')',
      'Giờ ra ca tự khai đang chờ quản trị xác nhận.',
      '/quan-tri/cham-cong?record=' || v_record.id::text
    )
    ON CONFLICT (recipient_id, event_key) WHERE event_key IS NOT NULL DO NOTHING;
  END LOOP;

  RETURN v_record;
END;
$$;

-- ============================================================
-- 3. OPTIMISTIC-LOCKED ATTENDANCE VERIFICATION (Separate In/Out, No Self-Approval)
-- ============================================================

CREATE OR REPLACE FUNCTION public.rpc_verify_attendance(
  p_record_id UUID,
  p_expected_revision INTEGER,
  p_check_in_status TEXT,
  p_check_out_status TEXT,
  p_conclusion_mode TEXT,
  p_late_minutes_override INTEGER,
  p_verified_in TEXT,
  p_verified_out TEXT,
  p_evidence TEXT,
  p_reason TEXT
)
RETURNS public.attendance_records
LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_actor_name TEXT;
  v_vn_now TIMESTAMP := timezone('Asia/Ho_Chi_Minh', now());
  v_vn_date DATE := v_vn_now::date;
  v_vn_time TEXT := to_char(v_vn_now, 'HH24:MI');
  v_rec public.attendance_records;
  v_late INTEGER := 0;
  v_conclusion TEXT := 'Chưa xác nhận';
  v_in TEXT := NULLIF(trim(COALESCE(p_verified_in, '')), '');
  v_out TEXT := NULLIF(trim(COALESCE(p_verified_out, '')), '');
BEGIN
  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = v_actor;

  SELECT * INTO v_rec FROM public.attendance_records WHERE id = p_record_id FOR UPDATE;
  IF v_rec IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy bản ghi chấm công.';
  END IF;

  IF v_rec.user_id = v_actor THEN
    RAISE EXCEPTION 'Không được tự duyệt hoặc trực tiếp sửa công của chính mình.';
  END IF;

  IF NOT (public.app_is_admin() OR public.app_is_assigned_mentor(v_rec.intake_id)) THEN
    RAISE EXCEPTION 'Không có quyền xác nhận bản ghi chấm công này.';
  END IF;

  IF v_rec.revision <> p_expected_revision THEN
    RAISE EXCEPTION 'CONFLICT_REVISION: Bản ghi đã được cập nhật bởi phiên khác. Vui lòng tải lại trước khi lưu.';
  END IF;

  IF v_rec.work_date > v_vn_date THEN
    RAISE EXCEPTION 'Không được xác nhận ngày trong tương lai.';
  END IF;

  IF p_check_in_status = 'Đã xác nhận' AND v_in IS NULL THEN
    RAISE EXCEPTION 'Cần nhập giờ vào thực tế khi xác nhận giờ vào.';
  END IF;

  IF p_check_out_status = 'Đã xác nhận' AND v_out IS NULL THEN
    RAISE EXCEPTION 'Không được tự xác nhận giờ ra khi chưa có giờ ra thực tế.';
  END IF;

  IF v_rec.work_date = v_vn_date AND ((v_in IS NOT NULL AND v_in > v_vn_time) OR (v_out IS NOT NULL AND v_out > v_vn_time)) THEN
    RAISE EXCEPTION 'Giờ vào/ra thực tế không được lớn hơn giờ Việt Nam hiện tại (%).', v_vn_time;
  END IF;

  IF v_in IS NOT NULL AND v_out IS NOT NULL AND v_out::time <= v_in::time THEN
    RAISE EXCEPTION 'Giờ ra thực tế phải sau giờ vào thực tế.';
  END IF;

  IF p_check_in_status = 'Từ chối' OR p_check_out_status = 'Từ chối' THEN
    v_late := 0;
    v_conclusion := 'Chưa xác nhận';
  ELSIF p_check_in_status = 'Đã xác nhận' THEN
    IF p_conclusion_mode = 'admin_ontime' THEN
      v_late := 0;
      v_conclusion := 'Đúng giờ';
    ELSIF p_conclusion_mode = 'admin_late' THEN
      IF COALESCE(p_late_minutes_override, 0) <= 0 THEN
        RAISE EXCEPTION 'Số phút đi trễ theo đối chiếu admin phải > 0.';
      END IF;
      v_late := p_late_minutes_override;
      v_conclusion := 'Trễ';
    ELSE
      v_late := GREATEST(0, (EXTRACT(EPOCH FROM (v_in::time - v_rec.late_threshold::time)) / 60)::INTEGER);
      v_conclusion := CASE WHEN v_late > 0 THEN 'Trễ' ELSE 'Đúng giờ' END;
    END IF;
  END IF;

  UPDATE public.attendance_records
  SET
    check_in_status = p_check_in_status,
    check_out_status = p_check_out_status,
    check_in_verified_by = CASE WHEN p_check_in_status = 'Đã xác nhận' THEN v_actor ELSE check_in_verified_by END,
    check_in_verified_at = CASE WHEN p_check_in_status = 'Đã xác nhận' THEN timezone('utc', now()) ELSE check_in_verified_at END,
    check_out_verified_by = CASE WHEN p_check_out_status = 'Đã xác nhận' THEN v_actor ELSE check_out_verified_by END,
    check_out_verified_at = CASE WHEN p_check_out_status = 'Đã xác nhận' THEN timezone('utc', now()) ELSE check_out_verified_at END,
    check_in_conclusion_mode = p_conclusion_mode,
    verified_clock_in = CASE WHEN p_check_in_status = 'Đã xác nhận' THEN v_in ELSE NULL END,
    verified_clock_out = CASE WHEN p_check_out_status = 'Đã xác nhận' THEN v_out ELSE NULL END,
    late_minutes = v_late,
    conclusion = v_conclusion,
    evidence = p_evidence,
    decision_reason = p_reason,
    revision = revision + 1,
    updated_at = timezone('utc', now())
  WHERE id = p_record_id
  RETURNING * INTO v_rec;

  INSERT INTO public.attendance_audit_logs (attendance_id, actor_id, actor_name, action, before_state, after_state, reason)
  VALUES (
    v_rec.id, v_actor, v_actor_name, 'Xác nhận / Điều chỉnh bảng công',
    'rev ' || p_expected_revision::text,
    p_check_in_status || '/' || p_check_out_status || ' (' || COALESCE(v_in, '—') || ' - ' || COALESCE(v_out, 'Chưa ra') || ' · ' || v_conclusion || ')',
    p_reason || ' [Căn cứ: ' || p_evidence || ']'
  );

  RETURN v_rec;
END;
$$;
