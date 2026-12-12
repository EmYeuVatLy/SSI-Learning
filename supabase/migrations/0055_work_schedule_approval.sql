CREATE TABLE public.work_schedule_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 membership_id uuid NOT NULL REFERENCES public.intake_memberships(id) ON DELETE CASCADE,
 learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 intake_id uuid NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
 weekdays integer[] NOT NULL CHECK(cardinality(weekdays) BETWEEN 1 AND 7 AND weekdays <@ ARRAY[1,2,3,4,5,6,7] AND array_position(weekdays,NULL) IS NULL),
 effective_from date NOT NULL,
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 approved_from date,
 reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 reviewed_at timestamptz,
 review_note text NOT NULL DEFAULT '' CHECK(length(review_note)<=1000),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((status='approved')=(approved_from IS NOT NULL)),
 CHECK(approved_from IS NULL OR approved_from>=effective_from)
);
CREATE UNIQUE INDEX work_schedule_one_pending ON public.work_schedule_requests(membership_id) WHERE status='pending';
CREATE INDEX work_schedule_effective ON public.work_schedule_requests(learner_id,intake_id,approved_from DESC,reviewed_at DESC) WHERE status='approved';
CREATE INDEX work_schedule_scope ON public.work_schedule_requests(intake_id,status);
ALTER TABLE public.work_schedule_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.work_schedule_requests FROM anon,authenticated;
GRANT SELECT ON public.work_schedule_requests TO authenticated;
GRANT ALL ON public.work_schedule_requests TO service_role;
CREATE POLICY work_schedule_read ON public.work_schedule_requests FOR SELECT TO authenticated USING(
 (SELECT public.app_is_active_user()) AND ((learner_id=(SELECT auth.uid()) AND (SELECT public.app_current_role())='learner')
 OR (SELECT public.app_is_admin()) OR public.app_is_assigned_mentor(intake_id))
);

CREATE FUNCTION public.rpc_request_work_schedule(p_membership_id uuid,p_weekdays integer[],p_effective_from date,p_note text DEFAULT '')
RETURNS public.work_schedule_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE m public.intake_memberships; r public.work_schedule_requests; today date:=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; end_day date; recipient uuid;
BEGIN
 IF NOT app_is_active_user() OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Chỉ học viên đang hoạt động được đăng ký lịch'; END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=p_membership_id AND user_id=auth.uid() FOR SHARE;
 IF NOT FOUND OR NOT m.is_current OR m.status<>'Đang tham gia' THEN RAISE EXCEPTION 'Không có đợt thực tập đang tham gia'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('work-schedule:'||m.id::text,0));
 SELECT least(coalesce(m.end_date,end_date),end_date) INTO end_day FROM intakes WHERE id=m.intake_id;
 IF p_effective_from IS NULL OR p_effective_from<greatest(today,m.internship_start_date) OR p_effective_from>end_day THEN RAISE EXCEPTION 'Ngày bắt đầu phải từ hôm nay, trong thời gian thực tập'; END IF;
 IF p_weekdays IS NULL OR cardinality(p_weekdays) NOT BETWEEN 1 AND 7 OR NOT p_weekdays<@ARRAY[1,2,3,4,5,6,7] OR array_position(p_weekdays,NULL) IS NOT NULL
 OR cardinality(p_weekdays)<>(SELECT count(DISTINCT d) FROM unnest(p_weekdays) d) THEN RAISE EXCEPTION 'Chọn ít nhất một thứ hợp lệ, không trùng'; END IF;
 IF p_note IS NULL OR length(p_note)>1000 THEN RAISE EXCEPTION 'Ghi chú tối đa 1000 ký tự'; END IF;
 IF EXISTS(SELECT 1 FROM work_schedule_requests WHERE membership_id=m.id AND status='pending') THEN RAISE EXCEPTION 'CONFLICT: Bạn đang có lịch chờ duyệt; hãy rút đề xuất trước khi gửi lại'; END IF;
 INSERT INTO work_schedule_requests(membership_id,learner_id,intake_id,weekdays,effective_from,note)
 VALUES(m.id,m.user_id,m.intake_id,ARRAY(SELECT d FROM unnest(p_weekdays) d ORDER BY d),p_effective_from,trim(p_note)) RETURNING * INTO r;
 FOR recipient IN SELECT id FROM profiles WHERE role='admin' AND account_status='active'
 UNION SELECT im.mentor_id FROM intake_mentors im JOIN profiles p ON p.id=im.mentor_id WHERE im.intake_id=m.intake_id AND im.is_active AND p.role='mentor' AND p.account_status='active'
 LOOP
  INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
  VALUES(recipient,'admin','work-schedule:'||r.id||':pending','Lịch đi làm mới chờ duyệt',(SELECT full_name FROM profiles WHERE id=m.user_id)||' · Đề xuất từ '||r.effective_from,'/quan-tri/cham-cong');
 END LOOP;
 RETURN r;
END $$;

CREATE FUNCTION public.rpc_review_work_schedule(p_id uuid,p_expected_revision integer,p_decision text,p_review_note text DEFAULT '')
RETURNS public.work_schedule_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.work_schedule_requests; m public.intake_memberships; apply_from date; end_day date;
BEGIN
 IF NOT app_is_active_user() THEN RAISE EXCEPTION 'FORBIDDEN: Phiên không hợp lệ'; END IF;
 SELECT * INTO r FROM work_schedule_requests WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đề xuất'; END IF;
 IF r.learner_id=auth.uid() OR NOT (app_is_admin() OR app_is_assigned_mentor(r.intake_id)) THEN RAISE EXCEPTION 'FORBIDDEN: Không được duyệt lịch ngoài phạm vi hoặc của chính mình'; END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=r.membership_id FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('work-schedule:'||r.membership_id::text,0));
 SELECT * INTO r FROM work_schedule_requests WHERE id=p_id FOR UPDATE;
 IF r.status<>'pending' OR r.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'CONFLICT: Đề xuất đã được xử lý, vui lòng tải lại'; END IF;
 IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR p_review_note IS NULL OR length(p_review_note)>1000 THEN RAISE EXCEPTION 'Quyết định hoặc ghi chú không hợp lệ'; END IF;
 IF p_decision='rejected' AND length(trim(p_review_note))<3 THEN RAISE EXCEPTION 'Cần ghi lý do từ chối'; END IF;
 IF p_decision='approved' THEN
  SELECT least(coalesce(m.end_date,end_date),end_date) INTO end_day FROM intakes WHERE id=m.intake_id;
  apply_from:=greatest(r.effective_from,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date);
  IF NOT m.is_current OR m.status<>'Đang tham gia' OR apply_from>end_day OR NOT EXISTS(SELECT 1 FROM profiles WHERE id=r.learner_id AND role='learner' AND account_status='active') THEN RAISE EXCEPTION 'Học viên không còn trong đợt thực tập đang hoạt động'; END IF;
 END IF;
 UPDATE work_schedule_requests SET status=p_decision,approved_from=apply_from,reviewed_by=auth.uid(),reviewed_at=now(),review_note=trim(p_review_note),revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
 VALUES(r.learner_id,'learner','work-schedule:'||r.id||':'||p_decision,CASE WHEN p_decision='approved' THEN 'Lịch đi làm đã được duyệt' ELSE 'Lịch đi làm chưa được chấp thuận' END,
 CASE WHEN p_decision='approved' THEN 'Áp dụng từ '||r.approved_from||'. ' ELSE '' END||r.review_note,'/hoc-vien/cham-cong');
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
 VALUES(auth.uid(),'REVIEW_WORK_SCHEDULE','work_schedule_request',r.id,to_jsonb(r),r.review_note);
 RETURN r;
END $$;

CREATE FUNCTION public.rpc_withdraw_work_schedule(p_id uuid,p_expected_revision integer)
RETURNS public.work_schedule_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.work_schedule_requests;
BEGIN
 IF NOT app_is_active_user() OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'FORBIDDEN: Không có quyền rút đề xuất'; END IF;
 SELECT * INTO r FROM work_schedule_requests WHERE id=p_id AND learner_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN: Không có quyền rút đề xuất'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('work-schedule:'||r.membership_id::text,0));
 SELECT * INTO r FROM work_schedule_requests WHERE id=p_id FOR UPDATE;
 IF r.status<>'pending' OR r.revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'CONFLICT: Đề xuất đã được xử lý, vui lòng tải lại'; END IF;
 UPDATE work_schedule_requests SET status='withdrawn',revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 RETURN r;
END $$;

CREATE FUNCTION public.app_is_scheduled_workday(p_user_id uuid,p_intake_id uuid,p_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT extract(isodow FROM p_date)::integer=ANY(coalesce((SELECT weekdays FROM work_schedule_requests
 WHERE learner_id=p_user_id AND intake_id=p_intake_id AND status='approved' AND approved_from<=p_date
 ORDER BY approved_from DESC,reviewed_at DESC,id DESC LIMIT 1),ARRAY[1,2,3,4,5]));
$$;
REVOKE ALL ON FUNCTION public.app_is_scheduled_workday(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.app_is_scheduled_workday(uuid,uuid,date) TO service_role;
CREATE FUNCTION public.guard_attendance_workday() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT app_is_scheduled_workday(NEW.user_id,NEW.intake_id,NEW.work_date) THEN RAISE EXCEPTION 'Ngày này không thuộc lịch đi làm đã được duyệt. Mặc định chỉ làm thứ 2 đến thứ 6'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_attendance_workday() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER attendance_workday_guard BEFORE INSERT ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_workday();

REVOKE ALL ON FUNCTION public.rpc_request_work_schedule(uuid,integer[],date,text),public.rpc_review_work_schedule(uuid,integer,text,text),public.rpc_withdraw_work_schedule(uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_work_schedule(uuid,integer[],date,text),public.rpc_review_work_schedule(uuid,integer,text,text),public.rpc_withdraw_work_schedule(uuid,integer) TO authenticated,service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'(''attendanceRecords'',',$patch$('workSchedules','SELECT * FROM public.work_schedule_requests ORDER BY id'),
  ('attendanceRecords',$patch$);
 EXECUTE definition;
END $$;
