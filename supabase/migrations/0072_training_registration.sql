ALTER TABLE public.training_sessions
  ALTER COLUMN course_id DROP NOT NULL,
  ADD COLUMN registration_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN registration_open boolean NOT NULL DEFAULT false,
  ADD COLUMN registration_closes_at timestamptz,
  ADD COLUMN event_kind text NOT NULL DEFAULT 'training' CHECK(event_kind IN ('training','talkshow')),
  ADD CONSTRAINT training_registration_window CHECK(
    NOT registration_enabled OR (registration_closes_at IS NOT NULL AND registration_closes_at <= scheduled_start)
  ),
  ADD CONSTRAINT standalone_training_requires_registration CHECK(course_id IS NOT NULL OR registration_enabled);
ALTER TABLE public.session_attendance ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision > 0);

CREATE FUNCTION public.app_can_review_training_session(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.app_has_live_session() AND public.app_is_active_user()
    AND public.app_current_role() IN ('admin','mentor') AND EXISTS (
      SELECT 1 FROM public.training_sessions s WHERE s.id=p_session
        AND public.training_visible(s.intake_id,s.course_id)
        AND (public.app_is_admin() OR public.app_is_assigned_mentor(s.intake_id))
    )
$$;
CREATE FUNCTION public.app_can_access_training_session(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.app_can_review_training_session(p_session) OR (
    public.app_has_live_session() AND public.app_is_active_user() AND public.app_current_role()='learner'
    AND EXISTS (
      SELECT 1 FROM public.training_sessions s WHERE s.id=p_session
        AND public.training_visible(s.intake_id,s.course_id) AND (
          (s.registration_enabled AND EXISTS (
            SELECT 1 FROM public.intake_memberships m
            WHERE m.intake_id=s.intake_id AND m.user_id=auth.uid() AND m.status='Đang tham gia'
          )) OR (NOT s.registration_enabled AND public.app_can_access_course(s.course_id))
        )
    )
  )
$$;
REVOKE ALL ON FUNCTION public.app_can_review_training_session(uuid),public.app_can_access_training_session(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.app_can_review_training_session(uuid),public.app_can_access_training_session(uuid) TO authenticated,service_role;
ALTER POLICY ssi_select ON public.training_sessions USING(public.app_can_access_training_session(id));
ALTER POLICY ssi_select ON public.session_attendance USING(
  public.app_can_review_training_session(session_id)
  OR (learner_id=auth.uid() AND public.app_can_access_training_session(session_id))
);

CREATE TABLE public.training_registrations (
  session_id uuid NOT NULL REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attending boolean NOT NULL,
  note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(session_id,learner_id)
);
ALTER TABLE public.training_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.training_registrations FROM public,anon,authenticated;
GRANT SELECT ON public.training_registrations TO authenticated;
GRANT ALL ON public.training_registrations TO service_role;
CREATE POLICY own_registration_or_staff ON public.training_registrations FOR SELECT TO authenticated USING(
  public.app_can_review_training_session(session_id)
  OR (learner_id=auth.uid() AND public.app_can_access_training_session(session_id))
);
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.training_registrations
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

CREATE FUNCTION public.rpc_create_training_registration(p_intake uuid,p_input jsonb)
RETURNS public.training_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.training_sessions; start_at timestamptz; end_at timestamptz; closes_at timestamptz;
BEGIN
  IF NOT public.app_has_live_session() OR NOT public.app_is_active_user()
    OR public.app_current_role() NOT IN ('admin','mentor')
    OR NOT (public.app_is_admin() OR public.app_is_assigned_mentor(p_intake))
    OR NOT EXISTS(SELECT 1 FROM public.intakes i WHERE i.id=p_intake AND i.status<>'Đã kết thúc')
    OR NOT public.training_visible(p_intake,NULL) THEN RAISE EXCEPTION 'FORBIDDEN: Không có quyền tạo buổi trong đợt này'; END IF;
  start_at := (p_input->>'scheduledStart')::timestamptz;
  end_at := (p_input->>'scheduledEnd')::timestamptz;
  closes_at := coalesce((p_input->>'registrationClosesAt')::timestamptz,start_at);
  IF start_at IS NULL OR end_at IS NULL OR start_at<=now() OR end_at<=start_at OR closes_at<=now() OR closes_at>start_at
    OR length(trim(coalesce(p_input->>'title',''))) NOT BETWEEN 2 AND 160
    OR coalesce(p_input->>'eventKind','') NOT IN ('training','talkshow')
    OR length(coalesce(p_input->>'locationOrLink',''))>2000 THEN RAISE EXCEPTION 'Thông tin hoặc thời gian buổi đăng ký không hợp lệ'; END IF;
  IF p_input->>'locationOrLink' ~* '^([a-z]+:)' AND p_input->>'locationOrLink' !~* '^https?://' THEN
    RAISE EXCEPTION 'Liên kết phải dùng http hoặc https';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('training-poll:'||p_intake::text,0));
  INSERT INTO public.training_sessions(intake_id,title,session_order,scheduled_start,scheduled_end,location_or_link,
    instructor_id,registration_enabled,registration_open,registration_closes_at,event_kind)
  VALUES(p_intake,trim(p_input->>'title'),coalesce((SELECT max(session_order)+1 FROM public.training_sessions WHERE intake_id=p_intake),1),
    start_at,end_at,coalesce(p_input->>'locationOrLink',''),auth.uid(),true,true,closes_at,p_input->>'eventKind')
  RETURNING * INTO result;
  INSERT INTO public.notifications(recipient_id,target_space,event_key,title,detail,link_path)
    SELECT DISTINCT m.user_id,'learner','training-registration:'||result.id,'Đăng ký '||result.title,
      'Có buổi training/talkshow mới trong đợt của bạn. Hãy đăng ký và tham gia điểm danh.',
      '/hoc-vien/lich-hoc'
    FROM public.intake_memberships m JOIN public.profiles p ON p.id=m.user_id
    WHERE m.intake_id=p_intake AND m.status='Đang tham gia' AND p.role='learner' AND p.account_status='active' AND p.archived_at IS NULL;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
    VALUES(auth.uid(),'CREATE_TRAINING_REGISTRATION','training_session',result.id,to_jsonb(result),'Mở đăng ký tham gia buổi');
  RETURN result;
END $$;

CREATE FUNCTION public.rpc_vote_training_registration(p_session uuid,p_attending boolean,p_note text,p_expected integer DEFAULT NULL)
RETURNS public.training_registrations LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE session public.training_sessions; result public.training_registrations;
BEGIN
  IF public.app_current_role()<>'learner' OR NOT public.app_can_access_training_session(p_session) THEN
    RAISE EXCEPTION 'FORBIDDEN: Không được đăng ký buổi này';
  END IF;
  SELECT * INTO session FROM public.training_sessions WHERE id=p_session FOR SHARE;
  IF NOT FOUND OR NOT session.registration_enabled OR NOT session.registration_open OR now()>=session.registration_closes_at THEN
    RAISE EXCEPTION 'Đăng ký buổi này đã đóng';
  END IF;
  IF p_attending IS NULL OR p_note IS NULL OR length(p_note)>1000 THEN RAISE EXCEPTION 'Lựa chọn đăng ký không hợp lệ'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('training-vote:'||p_session||':'||auth.uid(),0));
  SELECT * INTO result FROM public.training_registrations WHERE session_id=p_session AND learner_id=auth.uid() FOR UPDATE;
  IF FOUND THEN
    IF result.attending=p_attending AND result.note=trim(p_note) THEN RETURN result; END IF;
    IF p_expected IS DISTINCT FROM result.revision THEN RAISE EXCEPTION 'CONFLICT: Đăng ký đã đổi, hãy tải lại'; END IF;
    IF EXISTS(SELECT 1 FROM public.session_attendance a WHERE a.session_id=p_session AND a.learner_id=auth.uid() AND a.status<>'Chưa điểm danh') THEN
      RAISE EXCEPTION 'Buổi đã điểm danh; liên hệ người phụ trách để điều chỉnh';
    END IF;
    UPDATE public.training_registrations SET attending=p_attending,note=trim(p_note),revision=revision+1,updated_at=now()
      WHERE session_id=p_session AND learner_id=auth.uid() RETURNING * INTO result;
  ELSE
    IF coalesce(p_expected,0)<>0 THEN RAISE EXCEPTION 'CONFLICT: Không tìm thấy đăng ký'; END IF;
    INSERT INTO public.training_registrations(session_id,learner_id,attending,note)
      VALUES(p_session,auth.uid(),p_attending,trim(p_note)) RETURNING * INTO result;
  END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.rpc_set_training_registration_open(p_session uuid,p_expected integer,p_open boolean)
RETURNS public.training_sessions LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result public.training_sessions;
BEGIN
  IF NOT public.app_can_review_training_session(p_session) THEN RAISE EXCEPTION 'FORBIDDEN: Không phụ trách buổi này'; END IF;
  SELECT * INTO result FROM public.training_sessions WHERE id=p_session FOR UPDATE;
  IF NOT result.registration_enabled OR result.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT: Buổi đã thay đổi'; END IF;
  IF p_open IS NULL OR (p_open AND now()>=result.registration_closes_at) THEN RAISE EXCEPTION 'Đã qua hạn đăng ký'; END IF;
  IF result.registration_open=p_open THEN RETURN result; END IF;
  UPDATE public.training_sessions SET registration_open=p_open,revision=revision+1 WHERE id=p_session RETURNING * INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
    VALUES(auth.uid(),'SET_TRAINING_REGISTRATION_OPEN','training_session',p_session,to_jsonb(result),
      CASE WHEN p_open THEN 'Mở lại đăng ký' ELSE 'Đóng đăng ký' END);
  RETURN result;
END $$;

CREATE FUNCTION public.rpc_record_training_attendance(p_session uuid,p_learner uuid,p_status text,p_note text,p_expected integer DEFAULT NULL)
RETURNS public.session_attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE session public.training_sessions; result public.session_attendance;
BEGIN
  IF NOT public.app_can_review_training_session(p_session) OR p_learner=auth.uid() THEN
    RAISE EXCEPTION 'FORBIDDEN: Không có quyền điểm danh';
  END IF;
  SELECT * INTO session FROM public.training_sessions WHERE id=p_session FOR SHARE;
  IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_learner AND p.role='learner' AND p.account_status='active' AND p.archived_at IS NULL) THEN
    RAISE EXCEPTION 'Học viên không hoạt động';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('Chưa điểm danh','Có mặt','Đi muộn','Vắng','Có phép','Học bù')
    OR p_note IS NULL OR length(p_note)>1000 THEN RAISE EXCEPTION 'Trạng thái điểm danh không hợp lệ'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('training-vote:'||p_session||':'||p_learner,0));
  IF session.registration_enabled THEN
    IF NOT EXISTS(SELECT 1 FROM public.training_registrations r WHERE r.session_id=p_session AND r.learner_id=p_learner AND r.attending) THEN
      RAISE EXCEPTION 'Học viên chưa đăng ký tham gia buổi này';
    END IF;
    IF p_status<>'Chưa điểm danh' AND now()<session.scheduled_start THEN RAISE EXCEPTION 'Chưa đến giờ điểm danh buổi này'; END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM public.course_enrollments e WHERE e.course_id=session.course_id AND e.user_id=p_learner AND e.status='active') THEN
    RAISE EXCEPTION 'Học viên chưa ghi danh khóa này';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('training-attendance:'||p_session||':'||p_learner,0));
  SELECT * INTO result FROM public.session_attendance WHERE session_id=p_session AND learner_id=p_learner FOR UPDATE;
  IF FOUND THEN
    IF result.status=p_status AND result.note=trim(p_note) THEN RETURN result; END IF;
    IF p_expected IS NOT NULL AND result.revision<>p_expected THEN RAISE EXCEPTION 'CONFLICT: Điểm danh đã đổi'; END IF;
    UPDATE public.session_attendance SET status=p_status,note=trim(p_note),verified_by=auth.uid(),verified_at=now(),revision=revision+1
      WHERE id=result.id RETURNING * INTO result;
  ELSE
    IF coalesce(p_expected,0)<>0 THEN RAISE EXCEPTION 'CONFLICT: Chưa có bản điểm danh'; END IF;
    INSERT INTO public.session_attendance(session_id,learner_id,status,note,verified_by,verified_at)
      VALUES(p_session,p_learner,p_status,trim(p_note),auth.uid(),now()) RETURNING * INTO result;
  END IF;
  RETURN result;
END $$;
REVOKE INSERT,UPDATE,DELETE ON public.session_attendance FROM authenticated;
REVOKE ALL ON FUNCTION public.rpc_create_training_registration(uuid,jsonb),
  public.rpc_vote_training_registration(uuid,boolean,text,integer),
  public.rpc_set_training_registration_open(uuid,integer,boolean),
  public.rpc_record_training_attendance(uuid,uuid,text,text,integer) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_training_registration(uuid,jsonb),
  public.rpc_vote_training_registration(uuid,boolean,text,integer),
  public.rpc_set_training_registration_open(uuid,integer,boolean),
  public.rpc_record_training_attendance(uuid,uuid,text,text,integer) TO authenticated,service_role;

DO $migration$
DECLARE definition text;
BEGIN
  definition:=replace(pg_get_functiondef('public.guard_practice_scope()'::regprocedure),chr(13),'');
  IF strpos(definition,'WHERE course_id=course AND user_id=learner')=0 THEN RAISE EXCEPTION 'Unexpected training scope guard'; END IF;
  definition:=replace(definition,'IF NOT EXISTS(SELECT 1 FROM course_enrollments WHERE course_id=course AND user_id=learner)',
    'IF course IS NOT NULL AND NOT EXISTS(SELECT 1 FROM course_enrollments WHERE course_id=course AND user_id=learner)');
  EXECUTE definition;
  definition:=pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
  IF strpos(definition,'(''trainingSessions'',')=0 THEN RAISE EXCEPTION 'Unexpected workspace definition'; END IF;
  EXECUTE replace(definition,'(''trainingSessions'',',
    '(''trainingRegistrations'',''SELECT * FROM public.training_registrations ORDER BY session_id,learner_id''), (''trainingSessions'',');
END $migration$;
