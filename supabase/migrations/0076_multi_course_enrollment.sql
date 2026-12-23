-- One transaction for the whole selection. Reuse the single-course workflow
-- for memberships, templates, notifications and per-course audit entries.
CREATE FUNCTION public.rpc_enroll_courses(p_course_ids uuid[], p_user_ids uuid[])
RETURNS TABLE(course_id uuid, enrolled_count integer, skipped_count integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cid uuid;
  learner uuid;
  learners uuid[];
  pending uuid[];
  added integer;
  restored integer;
BEGIN
  IF NOT (public.app_has_live_session() AND public.app_is_admin()) IS TRUE THEN
    RAISE EXCEPTION 'Chỉ quản trị viên được ghi danh';
  END IF;
  IF coalesce(cardinality(p_course_ids),0) = 0 OR array_position(p_course_ids,NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Vui lòng chọn khóa học hợp lệ.';
  END IF;
  SELECT array_agg(DISTINCT id ORDER BY id) INTO learners FROM unnest(p_user_ids) AS ids(id);
  IF coalesce(cardinality(learners),0) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Danh sách cần từ 1 đến 500 người.';
  END IF;

  -- Use the same lock order as the existing RPC, even for overlapping batches.
  FOREACH learner IN ARRAY learners LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('membership:' || learner::text,0));
    PERFORM 1 FROM public.profiles p WHERE p.id=learner AND p.role='learner'
      AND p.account_status='active' AND p.archived_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Có tài khoản không phải học viên đang hoạt động.'; END IF;
  END LOOP;

  -- For learners without an intake, the first selected course sets the primary intake.
  FOR cid IN SELECT id FROM unnest(p_course_ids) WITH ORDINALITY AS ids(id,pos)
             GROUP BY id ORDER BY min(pos) LOOP
    PERFORM 1 FROM public.courses c WHERE c.id=cid AND public.training_visible(c.intake_id,c.id) FOR KEY SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Có khóa học không tồn tại hoặc không còn khả dụng.'; END IF;
    SELECT array_agg(u.id ORDER BY u.id) INTO pending FROM unnest(learners) AS u(id)
      WHERE NOT EXISTS (SELECT 1 FROM public.course_enrollments e
                        WHERE e.course_id=cid AND e.user_id=u.id AND e.status<>'suspended');
    added := 0;
    restored := 0;
    IF pending IS NOT NULL THEN
      SELECT r.enrolled_count INTO added FROM public.rpc_bulk_enroll_course(cid,pending) r;
      -- The legacy INSERT ignores conflicts. Restore only explicitly selected
      -- removals after the workflow has checked that the intake is still active.
      UPDATE public.course_enrollments e SET status='active', enrolled_by=auth.uid()
        WHERE e.course_id=cid AND e.user_id=ANY(pending) AND e.status='suspended';
      GET DIAGNOSTICS restored = ROW_COUNT;
      IF restored > 0 THEN
        INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
        VALUES(auth.uid(),'RESTORE_COURSE_ENROLLMENTS','course',cid::text,
               jsonb_build_object('restored_count',restored),'Ghi danh lại học viên đã gỡ');
      END IF;
    END IF;
    RETURN QUERY SELECT cid, added+restored, cardinality(learners)-added-restored;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.rpc_enroll_courses(uuid[],uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_enroll_courses(uuid[],uuid[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
