-- Hidden grades must not leak through historical revisions either.
REVOKE SELECT ON public.assignment_submission_revisions FROM authenticated;
GRANT SELECT(id,submission_id,revision_number,action,text_content,attachments,actor_id,created_at) ON public.assignment_submission_revisions TO authenticated;
CREATE FUNCTION public.rpc_read_submission_revisions() RETURNS SETOF public.assignment_submission_revisions
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE r assignment_submission_revisions; a assignments;
BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT h.* FROM assignment_submission_revisions h JOIN assignment_submissions s ON s.id=h.submission_id
 JOIN assignments x ON x.id=s.assignment_id WHERE s.learner_id=auth.uid() OR app_can_review_course(x.course_id) LOOP
   SELECT x.* INTO a FROM assignments x JOIN assignment_submissions s ON s.assignment_id=x.id WHERE s.id=r.submission_id;
   IF a.is_hidden_score AND NOT app_can_review_course(a.course_id) THEN r.score:=NULL;r.feedback:=''; END IF;
   RETURN NEXT r;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.rpc_read_submission_revisions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_read_submission_revisions() TO authenticated,service_role;
REVOKE INSERT ON public.checklist_history FROM authenticated;
CREATE FUNCTION public.log_checklist_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status OR NEW.evidence_text IS DISTINCT FROM OLD.evidence_text OR NEW.evidence_file_id IS DISTINCT FROM OLD.evidence_file_id OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
   INSERT INTO checklist_history(checklist_item_id,status,evidence_text,actor_id,reason)
   VALUES(NEW.id,NEW.status,NEW.evidence_text,coalesce(auth.uid(),NEW.reviewed_by,NEW.learner_id),coalesce(nullif(NEW.review_note,''),'Cập nhật minh chứng checklist'));
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER checklist_change_history AFTER UPDATE ON public.checklist_items FOR EACH ROW EXECUTE FUNCTION log_checklist_change();
