CREATE OR REPLACE FUNCTION public.rpc_bulk_enroll_course(p_course_id uuid,p_user_ids uuid[]) RETURNS TABLE(enrolled_count integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.courses; i public.intakes; m public.intake_memberships; uid uuid; n integer:=0; affected integer; cfg jsonb; item jsonb;
BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị viên được ghi danh'; END IF;
 IF cardinality(p_user_ids) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Danh sách cần từ 1 đến 500 người'; END IF;
 SELECT * INTO c FROM courses WHERE id=p_course_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Khóa học không tồn tại'; END IF;
 SELECT * INTO i FROM intakes WHERE id=c.intake_id;
 SELECT config INTO cfg FROM program_versions WHERE id=i.program_version_id;
 FOR uid IN SELECT DISTINCT unnest(p_user_ids) ORDER BY 1 LOOP
   PERFORM pg_advisory_xact_lock(hashtextextended('membership:'||uid::text,0));
   IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=uid AND role='learner' AND account_status='active') THEN RAISE EXCEPTION 'Có tài khoản không tồn tại, không phải người học hoặc đã khóa'; END IF;
   SELECT * INTO m FROM intake_memberships WHERE user_id=uid AND intake_id=i.id FOR UPDATE;
   IF FOUND AND m.status<>'Đang tham gia' THEN RAISE EXCEPTION 'Hồ sơ đã đình chỉ; cần xử lý vòng đời trước khi ghi danh'; END IF;
   IF NOT FOUND THEN
     IF EXISTS(SELECT 1 FROM intake_memberships WHERE user_id=uid AND is_current AND status='Đang tham gia') THEN RAISE EXCEPTION 'Đang thuộc đợt khác; cần thao tác chuyển đợt rõ ràng'; END IF;
     INSERT INTO intake_memberships(user_id,intake_id,program_version_id,internship_start_date,training_start_date,roadmap_start_date)
     VALUES(uid,i.id,i.program_version_id,i.start_date,i.start_date,i.start_date) RETURNING * INTO m;
   END IF;
   INSERT INTO course_enrollments(course_id,user_id,membership_id,enrolled_by,status) VALUES(c.id,uid,m.id,auth.uid(),'active') ON CONFLICT(course_id,user_id) DO NOTHING;
   GET DIAGNOSTICS affected=ROW_COUNT;n:=n+affected;
   FOR item IN SELECT value FROM jsonb_array_elements(coalesce(cfg#>'{templates,checklistItems}','[]'::jsonb)) LOOP
     INSERT INTO checklist_items(membership_id,course_id,learner_id,item_order,title,phase_label,due_week_label)
     VALUES(m.id,c.id,uid,(item->>'order')::integer,item->>'title',coalesce(item->>'phaseLabel',''),coalesce(item->>'dueWeekLabel','')) ON CONFLICT(membership_id,item_order) DO NOTHING;
   END LOOP;
   INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
   VALUES(uid,'learner','enroll:'||c.id::text||':'||uid::text,'Bạn được ghi danh: '||c.name,'Khóa học đã được giao bởi quản trị.','/hoc-vien/khoa-hoc/'||c.id::text)
   ON CONFLICT(recipient_id,event_key) WHERE event_key IS NOT NULL DO NOTHING;
 END LOOP;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason) VALUES(auth.uid(),'BULK_ENROLL','course',c.id::text,jsonb_build_object('users',p_user_ids,'new_count',n),'Ghi danh nguyên khối');
 RETURN QUERY SELECT n;
END $$;

CREATE FUNCTION public.rpc_manual_attendance(p_user_id uuid,p_work_date date,p_clock_in text,p_clock_out text,p_evidence text,p_reason text) RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.intake_memberships; cfg jsonb; r public.attendance_records; today date:=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; current_time_vn text:=to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh','HH24:MI'); BEGIN
 IF NOT app_is_admin() OR p_user_id=auth.uid() THEN RAISE EXCEPTION 'Không được tự bổ sung công hoặc thiếu quyền'; END IF;
 IF length(trim(coalesce(p_reason,'')))<3 OR length(trim(coalesce(p_evidence,'')))<3 THEN RAISE EXCEPTION 'Cần căn cứ và lý do'; END IF;
 IF p_clock_in IS NULL OR p_clock_in!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' OR (p_clock_out IS NOT NULL AND p_clock_out!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN RAISE EXCEPTION 'Giờ không hợp lệ'; END IF;
 IF p_work_date>today OR (p_work_date=today AND (p_clock_in>current_time_vn OR p_clock_out>current_time_vn)) OR p_clock_out<p_clock_in THEN RAISE EXCEPTION 'Ngày/giờ tương lai hoặc giờ ra trước giờ vào'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('clock:'||p_user_id::text,0));
 SELECT * INTO m FROM intake_memberships WHERE user_id=p_user_id AND internship_start_date<=p_work_date AND (end_date IS NULL OR end_date>=p_work_date) ORDER BY is_current DESC,created_at DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không có hồ sơ thực tập phù hợp ngày công'; END IF;
 IF EXISTS(SELECT 1 FROM attendance_records WHERE user_id=p_user_id AND work_date=p_work_date AND NOT archived) THEN RAISE EXCEPTION 'Ngày này đã có công; hãy điều chỉnh bản ghi đó'; END IF;
 SELECT config->'attendance' INTO cfg FROM program_versions WHERE id=m.program_version_id;
 INSERT INTO attendance_records(user_id,intake_id,work_date,self_clock_in,self_clock_out,shift_start,shift_end,late_threshold,evidence,decision_reason,check_out_status)
 VALUES(p_user_id,m.intake_id,p_work_date,p_clock_in,p_clock_out,coalesce(cfg->>'shiftStart','08:00'),coalesce(cfg->>'shiftEnd','17:00'),coalesce(cfg->>'lateThreshold','08:05'),p_evidence,p_reason,CASE WHEN p_clock_out IS NULL THEN 'Chưa bấm' ELSE 'Chờ duyệt' END) RETURNING * INTO r;
 INSERT INTO attendance_audit_logs(attendance_id,actor_id,actor_name,action,before_state,after_state,reason) SELECT r.id,auth.uid(),full_name,'Bổ sung công, chưa xác nhận','Chưa có',to_jsonb(r)::text,p_reason FROM profiles WHERE id=auth.uid();
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.rpc_manual_attendance(uuid,date,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_manual_attendance(uuid,date,text,text,text,text) TO authenticated,service_role;
