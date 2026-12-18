-- Attachments are private until a post by the same author links them in the same course.
ALTER TABLE public.file_objects DROP CONSTRAINT file_objects_entity_type_check;
ALTER TABLE public.file_objects ADD CONSTRAINT file_objects_entity_type_check CHECK(entity_type IN
 ('material','assignment_prompt','assignment_submission','checklist_evidence','journal_evidence','task_evidence','roadmap_evidence','discussion'));
ALTER TABLE public.discussion_posts ADD COLUMN attachment_id uuid REFERENCES public.file_objects(id) ON DELETE SET NULL;
CREATE INDEX discussion_post_attachment_idx ON public.discussion_posts(attachment_id) WHERE attachment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.app_can_upload_file(p_type text, p_entity uuid, p_course uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT app_is_active_user() AND p_course IS NOT NULL AND CASE
 WHEN p_type='discussion' THEN p_course=p_entity AND app_can_access_course(p_course)
 WHEN p_type IN ('material','assignment_prompt') THEN app_can_review_course(p_course)
   AND (p_entity=p_course OR EXISTS(SELECT 1 FROM assignments WHERE id=p_entity AND course_id=p_course))
 WHEN p_type='roadmap_evidence' THEN p_entity=p_course AND app_current_role()='learner' AND app_can_access_course(p_course) WHEN p_type='assignment_submission' THEN app_can_participate_course(p_course) AND EXISTS(
   SELECT 1 FROM assignments WHERE id=p_entity AND course_id=p_course AND (lock_at IS NULL OR lock_at>now()))
 WHEN p_type='checklist_evidence' THEN EXISTS(SELECT 1 FROM checklist_items x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Chưa nộp','Yêu cầu sửa') AND app_can_participate_course(p_course))
 WHEN p_type='journal_evidence' THEN EXISTS(SELECT 1 FROM weekly_journals x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Yêu cầu sửa','Mở lại') AND app_can_participate_course(p_course))
 WHEN p_type='task_evidence' THEN EXISTS(SELECT 1 FROM mentoring_tasks x WHERE x.id=p_entity AND x.course_id=p_course
   AND x.learner_id=auth.uid() AND x.status IN ('Nháp','Chưa nộp','Yêu cầu sửa') AND app_can_participate_course(p_course))
 ELSE false END;
$function$;

CREATE OR REPLACE FUNCTION public.app_can_read_file(target_file_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM file_objects f WHERE f.id=target_file_id AND (
  f.owner_id=auth.uid() OR app_is_admin() OR app_can_review_course(f.course_id)
  OR (f.entity_type='discussion' AND f.uploaded_at IS NOT NULL AND app_can_access_course(f.course_id)
      AND EXISTS(SELECT 1 FROM discussion_posts p JOIN discussion_threads t ON p.thread_id=t.id
        WHERE p.attachment_id=f.id AND t.course_id=f.course_id AND p.author_id=f.owner_id))
  OR (f.entity_type IN ('material','assignment_prompt') AND app_can_access_course(f.course_id))));
$function$;

CREATE POLICY discussion_owned_attachment ON public.discussion_posts AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (attachment_id IS NULL OR EXISTS (
 SELECT 1 FROM public.file_objects f JOIN public.discussion_threads t ON t.course_id=f.course_id
 WHERE f.id=attachment_id AND t.id=thread_id AND f.entity_type='discussion' AND f.owner_id=auth.uid()
 AND f.entity_id=t.course_id AND f.uploaded_at IS NOT NULL));

CREATE FUNCTION public.rpc_post_discussion(p_course uuid,p_title text,p_body text,p_file uuid DEFAULT NULL)
RETURNS public.discussion_threads LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE thread public.discussion_threads;
BEGIN
 IF NOT public.app_has_live_session() OR coalesce(length(trim(p_title)),0) NOT BETWEEN 3 AND 160
   OR coalesce(length(trim(p_body)),0) NOT BETWEEN 2 AND 4000
 THEN RAISE EXCEPTION 'Kiểm tra lại tiêu đề và nội dung'; END IF;
 INSERT INTO public.discussion_threads(course_id,author_id,title) VALUES(p_course,auth.uid(),trim(p_title)) RETURNING * INTO thread;
 INSERT INTO public.discussion_posts(thread_id,author_id,body,attachment_id) VALUES(thread.id,auth.uid(),trim(p_body),p_file);
 RETURN thread;
END $$;
REVOKE ALL ON FUNCTION public.rpc_post_discussion(uuid,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_post_discussion(uuid,text,text,uuid) TO authenticated;
