CREATE FUNCTION public.app_can_upload_file(p_type text,p_entity uuid,p_course uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND p_course IS NOT NULL AND CASE
 WHEN p_type IN ('material','assignment_prompt') THEN app_can_review_course(p_course)
   AND (p_entity=p_course OR EXISTS(SELECT 1 FROM assignments WHERE id=p_entity AND course_id=p_course))
 WHEN p_type='assignment_submission' THEN app_can_access_course(p_course) AND EXISTS(
   SELECT 1 FROM assignments WHERE id=p_entity AND course_id=p_course AND (lock_at IS NULL OR lock_at>now()))
 WHEN p_type='checklist_evidence' THEN EXISTS(SELECT 1 FROM checklist_items x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Yêu cầu sửa') AND app_can_access_course(p_course))
 WHEN p_type='journal_evidence' THEN EXISTS(SELECT 1 FROM weekly_journals x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Yêu cầu sửa','Mở lại') AND app_can_access_course(p_course))
 WHEN p_type='task_evidence' THEN EXISTS(SELECT 1 FROM mentoring_tasks x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Yêu cầu sửa') AND app_can_access_course(p_course))
 ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.app_can_upload_file(text,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_can_upload_file(text,uuid,uuid) TO authenticated,service_role;
DROP POLICY file_objects_insert ON public.file_objects;
CREATE POLICY file_objects_insert ON public.file_objects FOR INSERT WITH CHECK(
 owner_id=auth.uid() AND bucket_name='ssi-private-files'
 AND storage_path LIKE auth.uid()::text||'/'||entity_type||'/%'
 AND app_can_upload_file(entity_type,entity_id,course_id));
-- Storage metadata is set by the completion endpoint only, after server-side verification.
ALTER TABLE public.file_objects ADD COLUMN uploaded_at timestamptz;
UPDATE public.file_objects f SET uploaded_at=o.created_at FROM storage.objects o
 WHERE o.bucket_id=f.bucket_name AND o.name=f.storage_path;
REVOKE INSERT ON public.file_objects FROM authenticated;
GRANT INSERT(id,bucket_name,storage_path,original_name,mime_type,size_bytes,entity_type,entity_id,course_id,owner_id)
 ON public.file_objects TO authenticated;

-- Validate completed entity-bound files even when clients call PostgREST directly.
CREATE FUNCTION public.guard_evidence_file() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f uuid; kind text;
BEGIN
 IF TG_TABLE_NAME='assignment_submissions' THEN
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.latest_attachments) a WHERE NOT EXISTS(
     SELECT 1 FROM file_objects x WHERE x.id::text=a->>'fileId' AND x.owner_id=NEW.learner_id
     AND x.entity_type='assignment_submission' AND x.entity_id=NEW.assignment_id AND x.uploaded_at IS NOT NULL)) THEN
     RAISE EXCEPTION 'Tệp bài nộp chưa tải xong hoặc sai đối tượng';
   END IF;
 ELSIF TG_TABLE_NAME='learning_materials' THEN
   IF NEW.file_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM file_objects x WHERE x.id=NEW.file_id
      AND x.entity_type='material' AND x.course_id=NEW.course_id AND x.uploaded_at IS NOT NULL) THEN
     RAISE EXCEPTION 'Tệp học liệu không hợp lệ';
   END IF;
 ELSE
   f:=NEW.evidence_file_id;
   kind:=CASE TG_TABLE_NAME WHEN 'checklist_items' THEN 'checklist_evidence' ELSE 'task_evidence' END;
   IF f IS NOT NULL AND NOT EXISTS(SELECT 1 FROM file_objects x WHERE x.id=f AND x.owner_id=NEW.learner_id
      AND x.entity_type=kind AND x.entity_id=NEW.id AND x.uploaded_at IS NOT NULL) THEN
     RAISE EXCEPTION 'Tệp minh chứng chưa tải xong hoặc sai đối tượng';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_submission_file BEFORE INSERT OR UPDATE ON public.assignment_submissions FOR EACH ROW EXECUTE FUNCTION guard_evidence_file();
CREATE TRIGGER validate_checklist_file BEFORE INSERT OR UPDATE ON public.checklist_items FOR EACH ROW EXECUTE FUNCTION guard_evidence_file();
CREATE TRIGGER validate_task_file BEFORE INSERT OR UPDATE ON public.mentoring_tasks FOR EACH ROW EXECUTE FUNCTION guard_evidence_file();
CREATE TRIGGER validate_material_file BEFORE INSERT OR UPDATE ON public.learning_materials FOR EACH ROW EXECUTE FUNCTION guard_evidence_file();
