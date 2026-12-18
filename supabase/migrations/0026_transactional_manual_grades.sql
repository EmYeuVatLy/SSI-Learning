CREATE FUNCTION public.rpc_grade_manual_item(p_item uuid,p_learner uuid,p_score numeric,p_feedback text,p_reason text) RETURNS public.grades
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item grade_items; old grades; result grades;
BEGIN
 SELECT * INTO item FROM grade_items WHERE id=p_item;
 IF item.id IS NULL OR item.item_type<>'manual' OR NOT app_can_review_course(item.course_id) OR auth.uid()=p_learner THEN RAISE EXCEPTION 'Không có quyền chấm đầu điểm này'; END IF;
 IF NOT EXISTS(SELECT 1 FROM course_enrollments WHERE course_id=item.course_id AND user_id=p_learner) THEN RAISE EXCEPTION 'Người học chưa ghi danh'; END IF;
 IF p_score IS NOT NULL AND (p_score<0 OR p_score>item.max_score) THEN RAISE EXCEPTION 'Điểm ngoài thang chấm'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_item::text||p_learner::text,0));
 SELECT * INTO old FROM grades WHERE grade_item_id=p_item AND learner_id=p_learner FOR UPDATE;
 IF old.id IS NOT NULL AND old.score IS DISTINCT FROM p_score AND length(btrim(coalesce(p_reason,'')))<2 THEN RAISE EXCEPTION 'Đổi điểm cần có lý do'; END IF;
 INSERT INTO grades(grade_item_id,learner_id,score,feedback,updated_by) VALUES(p_item,p_learner,p_score,coalesce(p_feedback,''),auth.uid())
 ON CONFLICT(grade_item_id,learner_id) DO UPDATE SET score=excluded.score,feedback=excluded.feedback,updated_by=excluded.updated_by,updated_at=now() RETURNING * INTO result;
 INSERT INTO grade_history(grade_id,before_score,after_score,actor_id,reason) VALUES(result.id,old.score,p_score,auth.uid(),coalesce(p_reason,''));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rpc_grade_manual_item(uuid,uuid,numeric,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_grade_manual_item(uuid,uuid,numeric,text,text) TO authenticated,service_role;
REVOKE INSERT,UPDATE ON public.grades FROM authenticated;
