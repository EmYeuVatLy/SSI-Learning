CREATE FUNCTION public.rpc_create_course(p_input jsonb) RETURNS public.courses
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c courses; cfg jsonb; t jsonb; begin_at timestamptz; start_day date:=(p_input->>'startDate')::date; end_day date:=(p_input->>'endDate')::date;
BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị được tạo khóa học'; END IF;
 IF end_day<start_day THEN RAISE EXCEPTION 'Ngày kết thúc trước ngày bắt đầu'; END IF;
 SELECT pv.config INTO cfg FROM intakes i JOIN program_versions pv ON pv.id=i.program_version_id
 WHERE i.id=(p_input->>'intakeId')::uuid;
 IF cfg IS NULL THEN RAISE EXCEPTION 'Đợt chưa có cấu hình chương trình'; END IF;
 INSERT INTO courses(code,name,intake_id,description,start_date,end_date,pass_score,status,artwork_variant,created_by)
 VALUES(upper(p_input->>'code'),p_input->>'name',(p_input->>'intakeId')::uuid,coalesce(p_input->>'description',''),
 start_day,end_day,(p_input->>'passScore')::numeric,p_input->>'status',p_input->>'artworkVariant',auth.uid()) RETURNING * INTO c;
 INSERT INTO course_sections(course_id,group_key,title,sort_order) VALUES
 (c.id,'hoc_lieu','Nhóm 1: Học liệu chuẩn & Tuân thủ',1),(c.id,'thuc_hanh','Nhóm 2: Thực hành & KPI 11 chỉ số',2),
 (c.id,'bai_tap','Nhóm 3: Bài tập & Kiểm tra định kỳ',3),(c.id,'kem_cap','Nhóm 4: Kèm cặp & Hiện trạng',4);
 FOR t IN SELECT value FROM jsonb_array_elements(cfg->'templates'->'trainingSessions') LOOP
   -- The reference day is an offset from the course's first day in each training week.
   begin_at:=((start_day+((t->>'week')::integer-1)*7+(t->>'day')::integer)::text||' 09:00:00')::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
   INSERT INTO training_sessions(course_id,intake_id,title,session_order,scheduled_start,scheduled_end,location_or_link,instructor_id)
   VALUES(c.id,c.intake_id,t->>'title',(t->>'order')::integer,begin_at,begin_at+make_interval(mins=>(t->>'durationMinutes')::integer),'Phòng đào tạo chi nhánh SSI',auth.uid());
 END LOOP;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
 VALUES(auth.uid(),'CREATE_COURSE','course',c.id::text,to_jsonb(c),'Tạo khóa học và lịch từ phiên bản chương trình');
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.rpc_create_course(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_course(jsonb) TO authenticated,service_role;
