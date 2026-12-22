-- Compute the reviewable course IDs once per statement, not once per item.
-- The course SELECT policy also admits enrolled learners, so keep the explicit
-- review permission, active-session check, staff role check and ownership path.
ALTER POLICY ssi_select ON public.checklist_items USING (
  (SELECT public.app_is_active_user())
  AND (
    learner_id = (SELECT auth.uid())
    OR (
      (SELECT public.app_current_role()) IN ('admin', 'mentor')
      AND course_id = ANY (ARRAY(
        SELECT c.id FROM public.courses AS c
        WHERE public.app_can_review_course(c.id)
      ))
    )
  )
);
