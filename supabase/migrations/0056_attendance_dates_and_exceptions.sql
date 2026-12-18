-- Additive rules: original records remain intact; updates to an open shift do
-- not re-evaluate a subsequently changed schedule or membership.
CREATE FUNCTION public.app_valid_work_period(p_user uuid,p_intake uuid,p_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM intake_memberships m JOIN intakes i ON i.id=m.intake_id JOIN profiles p ON p.id=m.user_id
 WHERE m.user_id=p_user AND m.intake_id=p_intake AND m.is_current AND m.status='Đang tham gia'
 AND i.status IN ('Đang diễn ra','Sắp khai giảng') AND p.role='learner' AND p.account_status='active'
 AND p_date>=greatest(m.internship_start_date,i.start_date)
 AND p_date<=least(coalesce(m.end_date,i.end_date),i.end_date));
$$;
REVOKE ALL ON FUNCTION public.app_valid_work_period(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.app_valid_work_period(uuid,uuid,date) TO service_role;

CREATE TABLE public.work_day_exceptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), membership_id uuid NOT NULL REFERENCES intake_memberships(id) ON DELETE CASCADE,
 learner_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,intake_id uuid NOT NULL REFERENCES intakes(id) ON DELETE CASCADE,
 work_date date NOT NULL,reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 5 AND 1000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','rejected','withdrawn')),
 reviewed_by uuid REFERENCES profiles(id) ON DELETE SET NULL,reviewed_at timestamptz,review_note text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(length(review_note)<=1000)
);
CREATE UNIQUE INDEX work_day_one_pending ON work_day_exceptions(membership_id,work_date) WHERE status='pending';
CREATE UNIQUE INDEX work_day_one_approved ON work_day_exceptions(membership_id,work_date) WHERE status='approved';
CREATE INDEX work_day_exception_scope ON work_day_exceptions(intake_id,status,work_date);
ALTER TABLE work_day_exceptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON work_day_exceptions FROM anon,authenticated;GRANT SELECT ON work_day_exceptions TO authenticated;GRANT ALL ON work_day_exceptions TO service_role;
CREATE POLICY work_day_exception_read ON work_day_exceptions FOR SELECT TO authenticated USING(
 (SELECT app_is_active_user()) AND ((learner_id=(SELECT auth.uid()) AND (SELECT app_current_role())='learner') OR (SELECT app_is_admin()) OR app_is_assigned_mentor(intake_id)));

CREATE FUNCTION public.rpc_request_work_exception(p_membership_id uuid,p_date date,p_reason text) RETURNS public.work_day_exceptions
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE m intake_memberships;r work_day_exceptions;staff uuid;
BEGIN
 IF NOT app_is_active_user() OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Chỉ học viên được đề xuất ngoại lệ'; END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=p_membership_id AND user_id=auth.uid() FOR SHARE;
 IF NOT FOUND OR p_date IS NULL OR p_date<(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR NOT app_valid_work_period(m.user_id,m.intake_id,p_date) THEN RAISE EXCEPTION 'Ngày ngoại lệ phải từ hôm nay và trong thời gian thực tập đang hoạt động'; END IF;
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Cần lý do từ 5 đến 1000 ký tự'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('work-exception:'||m.id||':'||p_date,0));
 IF EXISTS(SELECT 1 FROM work_day_exceptions WHERE membership_id=m.id AND work_date=p_date AND status IN('pending','approved')) THEN RAISE EXCEPTION 'CONFLICT: Ngày này đã có đề xuất chờ duyệt hoặc ngoại lệ được duyệt'; END IF;
 INSERT INTO work_day_exceptions(membership_id,learner_id,intake_id,work_date,reason) VALUES(m.id,m.user_id,m.intake_id,p_date,trim(p_reason)) RETURNING * INTO r;
 FOR staff IN SELECT id FROM profiles WHERE role='admin' AND account_status='active'
 UNION SELECT im.mentor_id FROM intake_mentors im JOIN profiles p ON p.id=im.mentor_id WHERE im.intake_id=m.intake_id AND im.is_active AND p.role='mentor' AND p.account_status='active'
 LOOP INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
 VALUES(staff,'admin','work-exception:'||r.id||':pending','Ngoại lệ đi làm chờ duyệt',r.work_date||' · '||r.reason,'/quan-tri/cham-cong'); END LOOP;
 RETURN r;
END $$;

CREATE FUNCTION public.rpc_decide_work_exception(p_id uuid,p_expected_revision integer,p_status text,p_note text DEFAULT '') RETURNS public.work_day_exceptions
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r work_day_exceptions;m intake_memberships;
BEGIN
 IF NOT app_is_active_user() OR p_status IS NULL OR p_status NOT IN('approved','rejected','withdrawn') OR p_note IS NULL OR length(p_note)>1000 THEN RAISE EXCEPTION 'FORBIDDEN: Yêu cầu không hợp lệ'; END IF;
 SELECT * INTO r FROM work_day_exceptions WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đề xuất'; END IF;
 IF p_status='withdrawn' THEN
  IF r.learner_id<>auth.uid() OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Chỉ được rút đề xuất của chính mình'; END IF;
 ELSE
  IF r.learner_id=auth.uid() OR NOT(app_is_admin() OR app_is_assigned_mentor(r.intake_id)) THEN RAISE EXCEPTION 'FORBIDDEN: Không có quyền duyệt ngoại lệ này'; END IF;
  IF p_status='rejected' AND length(trim(p_note))<3 THEN RAISE EXCEPTION 'Cần lý do từ chối'; END IF;
 END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=r.membership_id FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('work-exception:'||r.membership_id||':'||r.work_date,0));
 SELECT * INTO r FROM work_day_exceptions WHERE id=p_id FOR UPDATE;
 IF r.status<>'pending' OR r.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'CONFLICT: Đề xuất đã được xử lý'; END IF;
 IF p_status='approved' AND (r.work_date<(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR NOT app_valid_work_period(r.learner_id,r.intake_id,r.work_date)) THEN RAISE EXCEPTION 'Không duyệt ngược ngày hoặc ngoài thời gian thực tập'; END IF;
 UPDATE work_day_exceptions SET status=p_status,reviewed_by=CASE WHEN p_status='withdrawn' THEN NULL ELSE auth.uid() END,reviewed_at=now(),review_note=trim(p_note),revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason) VALUES(auth.uid(),'DECIDE_WORK_EXCEPTION','work_day_exception',r.id,to_jsonb(r),coalesce(nullif(r.review_note,''),r.reason));
 IF p_status<>'withdrawn' THEN INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
 VALUES(r.learner_id,'learner','work-exception:'||r.id||':'||p_status,CASE WHEN p_status='approved' THEN 'Ngoại lệ đi làm đã được duyệt' ELSE 'Ngoại lệ đi làm bị từ chối' END,r.work_date||' · '||r.review_note,'/hoc-vien/cham-cong'); END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.rpc_request_work_exception(uuid,date,text),public.rpc_decide_work_exception(uuid,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_work_exception(uuid,date,text),public.rpc_decide_work_exception(uuid,integer,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.app_is_scheduled_workday(p_user_id uuid,p_intake_id uuid,p_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM work_day_exceptions WHERE learner_id=p_user_id AND intake_id=p_intake_id AND work_date=p_date AND status='approved') THEN true
 WHEN EXISTS(SELECT 1 FROM calendar_holidays WHERE p_date BETWEEN starts_on AND ends_on) THEN false
 ELSE extract(isodow FROM p_date)::integer=ANY(coalesce((SELECT weekdays FROM work_schedule_requests WHERE learner_id=p_user_id AND intake_id=p_intake_id AND status='approved' AND approved_from<=p_date ORDER BY approved_from DESC,reviewed_at DESC,id DESC LIMIT 1),ARRAY[1,2,3,4,5])) END;
$$;
CREATE OR REPLACE FUNCTION public.guard_attendance_workday() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT app_is_scheduled_workday(NEW.user_id,NEW.intake_id,NEW.work_date) THEN RAISE EXCEPTION 'Ngày này không thuộc lịch đi làm hoặc là ngày nghỉ; cần ngoại lệ theo ngày được duyệt'; END IF;
 IF NEW.work_date>(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR NOT app_valid_work_period(NEW.user_id,NEW.intake_id,NEW.work_date) THEN RAISE EXCEPTION 'Ngày công ngoài thời gian thực tập hoặc hồ sơ không đang tham gia'; END IF;
 RETURN NEW;
END $$;
-- The inner verifier already enforces scope, self-approval, times and revision.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF NOT app_is_admin() THEN RAISE EXCEPTION ''Chỉ quản trị viên được xác nhận công''; END IF;',
 'IF NOT app_is_active_user() OR app_current_role() NOT IN (''admin'',''mentor'') THEN RAISE EXCEPTION ''Không có quyền xác nhận công''; END IF;');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'(''workSchedules'',',$patch$('workExceptions','SELECT * FROM public.work_day_exceptions ORDER BY id'),
 ('workSchedules',$patch$);EXECUTE definition;
END $$;
