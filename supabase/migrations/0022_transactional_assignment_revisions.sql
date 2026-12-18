CREATE UNIQUE INDEX assignment_revision_unique ON public.assignment_submission_revisions(submission_id,revision_number);
CREATE FUNCTION public.rpc_save_submission(p_assignment uuid,p_input jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a assignments; s assignment_submissions; mode text:=coalesce(p_input->>'mode','submit'); files jsonb:=coalesce(p_input->'attachments','[]');
BEGIN
 SELECT * INTO a FROM assignments WHERE id=p_assignment;
 IF a.id IS NULL OR NOT app_can_access_course(a.course_id) OR app_current_role()<>'learner' THEN RAISE EXCEPTION 'Không có quyền nộp bài'; END IF;
 IF mode NOT IN ('draft','submit') THEN RAISE EXCEPTION 'Thao tác không hợp lệ'; END IF;
 IF mode='submit' AND btrim(coalesce(p_input->>'text',''))='' AND jsonb_array_length(files)=0 THEN RAISE EXCEPTION 'Bài nộp không được trống'; END IF;
 IF a.lock_at IS NOT NULL AND now()>a.lock_at THEN RAISE EXCEPTION 'Bài tập đã khóa'; END IF;
 IF mode='submit' AND NOT a.allow_late AND now()>a.due_at THEN RAISE EXCEPTION 'Không cho nộp muộn'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_assignment::text,0));
 SELECT * INTO s FROM assignment_submissions WHERE assignment_id=p_assignment AND learner_id=auth.uid() FOR UPDATE;
 IF s.id IS NOT NULL AND s.status NOT IN ('Nháp','Yêu cầu nộp lại') THEN RAISE EXCEPTION 'Bài đã nộp cần người phụ trách mở lại'; END IF;
 IF s.id IS NULL THEN
   INSERT INTO assignment_submissions(assignment_id,learner_id) VALUES(p_assignment,auth.uid()) RETURNING * INTO s;
 ELSE s.revision:=s.revision+1;
 END IF;
 -- Validate attachments explicitly: this definer owns the write, so cannot rely on learner triggers.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(files) f WHERE NOT EXISTS(SELECT 1 FROM file_objects x
 WHERE x.id::text=f->>'fileId' AND x.owner_id=auth.uid() AND x.entity_type='assignment_submission' AND x.entity_id=p_assignment AND x.uploaded_at IS NOT NULL)) THEN RAISE EXCEPTION 'Tệp bài nộp không hợp lệ'; END IF;
 UPDATE assignment_submissions SET latest_text=coalesce(p_input->>'text',''),latest_attachments=files,
 status=CASE WHEN mode='submit' THEN 'Đã nộp' ELSE 'Nháp' END,submitted_at=CASE WHEN mode='submit' THEN now() ELSE NULL END,
 is_late=mode='submit' AND now()>a.due_at,score=NULL,feedback='',graded_by=NULL,graded_at=NULL,revision=s.revision,updated_at=now()
 WHERE id=s.id RETURNING * INTO s;
 INSERT INTO assignment_submission_revisions(submission_id,revision_number,action,text_content,attachments,actor_id)
 VALUES(s.id,s.revision,CASE WHEN mode='submit' THEN 'Nộp bài' ELSE 'Lưu nháp' END,s.latest_text,s.latest_attachments,auth.uid());
 RETURN s.id;
END $$;

CREATE FUNCTION public.rpc_grade_submission(p_submission uuid,p_input jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s assignment_submissions; a assignments; points numeric:=nullif(p_input->>'score','')::numeric; resubmit boolean:=coalesce((p_input->>'requestResubmit')::boolean,false);
BEGIN
 SELECT * INTO s FROM assignment_submissions WHERE id=p_submission FOR UPDATE;
 SELECT * INTO a FROM assignments WHERE id=s.assignment_id;
 IF s.id IS NULL OR NOT app_can_review_course(a.course_id) OR s.learner_id=auth.uid() THEN RAISE EXCEPTION 'Không có quyền chấm bài'; END IF;
 IF s.status NOT IN ('Đã nộp','Đã chấm','Yêu cầu nộp lại') THEN RAISE EXCEPTION 'Người học chưa nộp bài'; END IF;
 IF points IS NOT NULL AND (points<0 OR points>a.max_score) THEN RAISE EXCEPTION 'Điểm ngoài thang chấm'; END IF;
 UPDATE assignment_submissions SET score=CASE WHEN resubmit THEN NULL ELSE points END,feedback=coalesce(p_input->>'feedback',''),
 status=CASE WHEN resubmit THEN 'Yêu cầu nộp lại' WHEN points IS NULL THEN 'Đã nộp' ELSE 'Đã chấm' END,
 graded_by=auth.uid(),graded_at=now(),revision=revision+1,updated_at=now() WHERE id=s.id RETURNING * INTO s;
 INSERT INTO assignment_submission_revisions(submission_id,revision_number,action,text_content,attachments,score,feedback,actor_id)
 VALUES(s.id,s.revision,CASE WHEN resubmit THEN 'Yêu cầu nộp lại' ELSE 'Chấm điểm' END,s.latest_text,s.latest_attachments,s.score,s.feedback,auth.uid());
 RETURN s.id;
END $$;
REVOKE ALL ON FUNCTION public.rpc_save_submission(uuid,jsonb),public.rpc_grade_submission(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_save_submission(uuid,jsonb),public.rpc_grade_submission(uuid,jsonb) TO authenticated,service_role;
-- Every submission and grade now writes its revision in the same transaction.
REVOKE INSERT,UPDATE ON public.assignment_submissions FROM authenticated;
