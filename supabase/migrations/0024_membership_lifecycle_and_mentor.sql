ALTER TABLE public.intake_memberships ADD COLUMN revision integer NOT NULL DEFAULT 1;
CREATE FUNCTION public.rpc_set_intake_mentor(p_intake uuid,p_mentor uuid,p_active boolean,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT app_is_admin() OR length(btrim(p_reason))<2 THEN RAISE EXCEPTION 'Cần quyền quản trị và lý do'; END IF;
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_mentor AND role='mentor' AND account_status='active') THEN RAISE EXCEPTION 'Mentor không hợp lệ'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_intake::text||p_mentor::text,0));
 IF p_active THEN
   INSERT INTO intake_mentors(intake_id,mentor_id,assigned_by) VALUES(p_intake,p_mentor,auth.uid())
   ON CONFLICT(intake_id,mentor_id) WHERE is_active=true DO NOTHING;
 ELSE UPDATE intake_mentors SET is_active=false,revoked_at=now() WHERE intake_id=p_intake AND mentor_id=p_mentor AND is_active;
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
 VALUES(auth.uid(),CASE WHEN p_active THEN 'ASSIGN_MENTOR' ELSE 'REVOKE_MENTOR' END,'intake',p_intake::text,jsonb_build_object('mentorId',p_mentor),p_reason);
END $$;

CREATE FUNCTION public.rpc_update_membership(p_id uuid,p_expected integer,p_input jsonb) RETURNS public.intake_memberships
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m intake_memberships; updated intake_memberships; new_status text; locked_dates boolean;
BEGIN
 IF NOT app_is_admin() OR length(btrim(coalesce(p_input->>'reason','')))<2 THEN RAISE EXCEPTION 'Cần quyền quản trị và lý do'; END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=p_id FOR UPDATE;
 IF m.id IS NULL THEN RAISE EXCEPTION 'Không có hồ sơ'; END IF;
 IF m.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 new_status:=coalesce(p_input->>'status',m.status);
 locked_dates:=EXISTS(SELECT 1 FROM weekly_journals WHERE membership_id=m.id) OR EXISTS(SELECT 1 FROM attendance_records WHERE user_id=m.user_id AND intake_id=m.intake_id);
 IF locked_dates AND ((p_input ? 'roadmapStartDate' AND (p_input->>'roadmapStartDate')::date<>m.roadmap_start_date)
  OR (p_input ? 'internshipStartDate' AND (p_input->>'internshipStartDate')::date<>m.internship_start_date)
  OR (p_input ? 'trainingStartDate' AND (p_input->>'trainingStartDate')::date<>m.training_start_date)) THEN
  RAISE EXCEPTION 'Mốc đã dùng trong nhật ký/chấm công phải giữ nguyên; hãy chuyển sang hồ sơ đợt mới';
 END IF;
 UPDATE intake_memberships SET status=new_status,
 internship_start_date=coalesce((p_input->>'internshipStartDate')::date,m.internship_start_date),
 training_start_date=coalesce((p_input->>'trainingStartDate')::date,m.training_start_date),
 roadmap_start_date=coalesce((p_input->>'roadmapStartDate')::date,m.roadmap_start_date),
 end_date=CASE WHEN p_input ? 'endDate' THEN (p_input->>'endDate')::date ELSE m.end_date END,
 revision=revision+1,updated_at=now() WHERE id=m.id RETURNING * INTO updated;
 IF updated.end_date<updated.internship_start_date THEN RAISE EXCEPTION 'Ngày kết thúc trước ngày nhận việc'; END IF;
 IF p_input ? 'privateNote' THEN
 INSERT INTO membership_private_notes(membership_id,note,updated_by,updated_at) VALUES(m.id,p_input->>'privateNote',auth.uid(),now())
 ON CONFLICT(membership_id) DO UPDATE SET note=excluded.note,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 END IF;
 IF new_status<>m.status THEN
   UPDATE course_enrollments SET status=CASE WHEN new_status='Đang tham gia' AND m.is_current THEN 'active' ELSE 'suspended' END WHERE membership_id=m.id;
   INSERT INTO lifecycle_history(user_id,membership_id,action,from_intake_id,to_intake_id,from_status,to_status,actor_id,reason)
   VALUES(m.user_id,m.id,'Cập nhật trạng thái vòng đời thực tập',m.intake_id,m.intake_id,m.status,new_status,auth.uid(),p_input->>'reason');
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),'UPDATE_MEMBERSHIP','intake_membership',m.id::text,to_jsonb(m),to_jsonb(updated),p_input->>'reason');
 RETURN updated;
END $$;

CREATE FUNCTION public.rpc_transfer_membership(p_id uuid,p_expected integer,p_intake uuid,p_input jsonb) RETURNS public.intake_memberships
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old intake_memberships; v_next intake_memberships; target intakes;
BEGIN
 IF NOT app_is_admin() OR length(btrim(coalesce(p_input->>'reason','')))<2 THEN RAISE EXCEPTION 'Cần quyền quản trị và lý do'; END IF;
 SELECT * INTO old FROM intake_memberships WHERE id=p_id FOR UPDATE;
 IF old.id IS NULL OR NOT old.is_current THEN RAISE EXCEPTION 'Hồ sơ không phải đợt hiện tại'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('membership:'||old.user_id::text,0));
 IF old.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 SELECT * INTO target FROM intakes WHERE id=p_intake AND status<>'Đã kết thúc';
 IF target.id IS NULL OR p_intake=old.intake_id OR EXISTS(SELECT 1 FROM intake_memberships WHERE user_id=old.user_id AND intake_id=p_intake) THEN RAISE EXCEPTION 'Đợt đích không hợp lệ hoặc đã có hồ sơ'; END IF;
 IF EXISTS(SELECT 1 FROM attendance_records WHERE user_id=old.user_id AND NOT archived AND self_clock_out IS NULL) THEN RAISE EXCEPTION 'Phải kết thúc ca đang mở trước khi chuyển đợt'; END IF;
 UPDATE intake_memberships SET is_current=false,status='Rút khỏi đợt',revision=revision+1,updated_at=now() WHERE id=old.id;
 UPDATE course_enrollments SET status='suspended' WHERE membership_id=old.id;
 INSERT INTO intake_memberships(user_id,intake_id,program_version_id,internship_start_date,training_start_date,roadmap_start_date,end_date)
 VALUES(old.user_id,target.id,target.program_version_id,(p_input->>'internshipStartDate')::date,(p_input->>'trainingStartDate')::date,(p_input->>'roadmapStartDate')::date,(p_input->>'endDate')::date) RETURNING * INTO v_next;
 IF v_next.end_date<v_next.internship_start_date THEN RAISE EXCEPTION 'Ngày kết thúc trước ngày nhận việc'; END IF;
 INSERT INTO lifecycle_history(user_id,membership_id,action,from_intake_id,to_intake_id,from_status,to_status,actor_id,reason)
 VALUES(old.user_id,v_next.id,'Chuyển đợt giữ hồ sơ cũ',old.intake_id,v_next.intake_id,old.status,v_next.status,auth.uid(),p_input->>'reason');
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),'TRANSFER_MEMBERSHIP','intake_membership',v_next.id::text,to_jsonb(old),to_jsonb(v_next),p_input->>'reason');
 RETURN v_next;
END $$;
REVOKE ALL ON FUNCTION public.rpc_set_intake_mentor(uuid,uuid,boolean,text),public.rpc_update_membership(uuid,integer,jsonb),public.rpc_transfer_membership(uuid,integer,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_set_intake_mentor(uuid,uuid,boolean,text),public.rpc_update_membership(uuid,integer,jsonb),public.rpc_transfer_membership(uuid,integer,uuid,jsonb) TO authenticated,service_role;
REVOKE UPDATE ON public.intake_memberships FROM authenticated;
