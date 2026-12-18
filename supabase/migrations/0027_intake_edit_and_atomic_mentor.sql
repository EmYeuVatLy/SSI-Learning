CREATE FUNCTION public.rpc_save_intake(p_id uuid,p_input jsonb) RETURNS public.intakes
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result intakes; previous intakes; old_mentor uuid;
BEGIN
 IF NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị được sửa đợt'; END IF;
 IF (p_input->>'endDate')::date<(p_input->>'startDate')::date THEN RAISE EXCEPTION 'Ngày kết thúc trước ngày bắt đầu'; END IF;
 IF p_id IS NULL THEN
   INSERT INTO intakes(code,name,program_version_id,start_date,end_date,status,created_by)
   VALUES(upper(p_input->>'code'),p_input->>'name',(p_input->>'programVersionId')::uuid,(p_input->>'startDate')::date,(p_input->>'endDate')::date,p_input->>'status',auth.uid()) RETURNING * INTO result;
 ELSE
   SELECT * INTO previous FROM intakes WHERE id=p_id FOR UPDATE;
   IF previous.id IS NULL THEN RAISE EXCEPTION 'Không tìm thấy đợt'; END IF;
   IF previous.program_version_id<>(p_input->>'programVersionId')::uuid AND (EXISTS(SELECT 1 FROM intake_memberships WHERE intake_id=p_id) OR EXISTS(SELECT 1 FROM courses WHERE intake_id=p_id)) THEN
    RAISE EXCEPTION 'Đợt đã dùng phải giữ phiên bản chương trình; hãy tạo đợt mới';
   END IF;
   UPDATE intakes SET code=upper(p_input->>'code'),name=p_input->>'name',program_version_id=(p_input->>'programVersionId')::uuid,
   start_date=(p_input->>'startDate')::date,end_date=(p_input->>'endDate')::date,status=p_input->>'status' WHERE id=p_id RETURNING * INTO result;
 END IF;
 IF p_input ? 'mentorId' THEN
   IF nullif(p_input->>'mentorId','') IS NOT NULL THEN PERFORM rpc_set_intake_mentor(result.id,(p_input->>'mentorId')::uuid,true,'Phân công khi lưu thông tin đợt'); END IF;
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),CASE WHEN p_id IS NULL THEN 'CREATE_INTAKE' ELSE 'UPDATE_INTAKE' END,'intake',result.id::text,to_jsonb(previous),to_jsonb(result),'Lưu thông tin đợt và mentor trong cùng giao dịch');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rpc_save_intake(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_save_intake(uuid,jsonb) TO authenticated,service_role;
