-- A file has one policy even if referenced by several lessons.
ALTER TABLE public.file_objects ADD COLUMN material_access text NOT NULL DEFAULT 'download'
  CHECK (material_access IN ('download','view','hidden')
    AND (entity_type='material' OR material_access='download')
    AND (material_access<>'view' OR mime_type<>'application/msword'));
GRANT INSERT (material_access) ON public.file_objects TO authenticated;

-- Storage must not hand out the original file through a direct client request.
-- Keep all existing enrollment and file-scope policies in force.
CREATE POLICY material_original_access ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
USING (bucket_id <> 'ssi-private-files' OR EXISTS (
  SELECT 1 FROM public.file_objects f WHERE f.storage_path=objects.name AND f.bucket_name=objects.bucket_id
    AND (f.entity_type<>'material' OR public.app_can_review_course(f.course_id)
      OR (f.material_access='download' AND f.uploaded_at IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.learning_materials m WHERE m.file_object_id=f.id AND m.course_id=f.course_id)))
));

CREATE POLICY material_metadata_access ON public.file_objects AS RESTRICTIVE FOR SELECT TO authenticated
USING (entity_type<>'material' OR public.app_can_review_course(course_id)
  OR (material_access<>'hidden' AND uploaded_at IS NOT NULL AND public.app_can_access_course(course_id)
      AND EXISTS (SELECT 1 FROM public.learning_materials m
                  WHERE m.file_object_id=file_objects.id AND m.course_id=file_objects.course_id)));

CREATE FUNCTION public.rpc_set_material_access(p_file uuid, p_access text, p_expected text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE f public.file_objects;
BEGIN
  SELECT * INTO f FROM public.file_objects WHERE id=p_file AND entity_type='material'
    AND uploaded_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND OR (public.app_has_live_session() AND public.app_can_review_course(f.course_id)
       AND (public.app_is_admin() OR f.owner_id=auth.uid())) IS NOT TRUE
      OR NOT EXISTS (SELECT 1 FROM public.learning_materials m WHERE m.file_object_id=f.id AND m.course_id=f.course_id)
  THEN RAISE EXCEPTION 'Bạn không có quyền chỉnh sửa tệp này.' USING ERRCODE='42501'; END IF;
  IF f.material_access IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'Quyền đã thay đổi. Vui lòng tải lại trang.' USING ERRCODE='40001';
  END IF;
  IF p_access IS NULL OR p_access NOT IN ('download','view','hidden') THEN
    RAISE EXCEPTION 'Quyền học liệu không hợp lệ.';
  END IF;
  IF p_access='view' AND f.mime_type='application/msword' THEN
    RAISE EXCEPTION 'Hãy chuyển tệp DOC sang PDF hoặc DOCX để chỉ cho xem.';
  END IF;
  IF f.material_access<>p_access THEN
    UPDATE public.file_objects SET material_access=p_access WHERE id=f.id;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
    VALUES(auth.uid(),'SET_MATERIAL_ACCESS','file_object',f.id::text,
      jsonb_build_object('access',f.material_access),jsonb_build_object('access',p_access),'Đổi quyền tệp học liệu');
  END IF;
  RETURN p_access;
END $$;
REVOKE ALL ON FUNCTION public.rpc_set_material_access(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_set_material_access(uuid,text,text) TO authenticated;

-- Include the permission in the existing RLS-scoped metadata without revealing storage paths.
DO $$
DECLARE
  definition text := pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
  original text := 'owner_id,created_at FROM public.file_objects ORDER BY id';
BEGIN
  IF strpos(definition,original)=0 THEN RAISE EXCEPTION 'Unexpected workspace file projection'; END IF;
  EXECUTE replace(definition,original,'owner_id,created_at,material_access FROM public.file_objects ORDER BY id');
END $$;
NOTIFY pgrst, 'reload schema';
