DROP POLICY mentor_work_admin_insert ON public.mentor_work_tasks;
CREATE POLICY mentor_work_admin_insert ON public.mentor_work_tasks FOR INSERT WITH CHECK(app_is_active_user() AND app_is_admin() AND assigned_by=auth.uid()
 AND EXISTS(SELECT 1 FROM courses c WHERE c.id=mentor_work_tasks.course_id AND c.intake_id=mentor_work_tasks.intake_id)
 AND EXISTS(SELECT 1 FROM profiles p JOIN intake_mentors im ON im.mentor_id=p.id WHERE im.intake_id=mentor_work_tasks.intake_id AND im.is_active AND p.id=mentor_work_tasks.mentor_id AND p.role IN ('admin','mentor') AND p.account_status='active' AND p.archived_at IS NULL));
