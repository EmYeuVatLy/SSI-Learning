-- Read policy checks session once per query. Mutation policies remain separate;
-- a permissive FOR ALL policy otherwise makes SELECT execute its write guards too.
DROP POLICY checklist_read ON public.checklist_items;
DROP POLICY checklist_write ON public.checklist_items;
CREATE POLICY checklist_read ON public.checklist_items FOR SELECT USING(
 (SELECT app_is_active_user()) AND (learner_id=(SELECT auth.uid()) OR
 ((SELECT app_current_role()) IN ('admin','mentor') AND app_can_review_course(course_id))));
CREATE POLICY checklist_insert ON public.checklist_items FOR INSERT WITH CHECK(app_can_review_course(course_id));
CREATE POLICY checklist_update ON public.checklist_items FOR UPDATE USING(
 app_can_review_course(course_id) OR (learner_id=auth.uid() AND app_can_participate_course(course_id))) WITH CHECK(
 app_can_review_course(course_id) OR (learner_id=auth.uid() AND app_can_participate_course(course_id)));
CREATE POLICY checklist_delete ON public.checklist_items FOR DELETE USING(app_is_admin());

-- Repair an older pilot installation whose whitespace prevented this change.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 IF definition NOT LIKE '%source.name NOT IN%' THEN
  definition:=replace(definition,'EXECUTE ''SELECT coalesce(jsonb_agg(t)',
  $patch$IF app_current_role()='manager' AND source.name NOT IN ('intakes','programs','programVersions','notifications','systemSettings') THEN
    result:=result||jsonb_build_object(source.name,'[]'::jsonb); CONTINUE;
  END IF;
  EXECUTE 'SELECT coalesce(jsonb_agg(t)$patch$);
  IF definition NOT LIKE '%source.name NOT IN%' THEN RAISE EXCEPTION 'Không áp dụng được giới hạn workspace quản lý'; END IF;
  EXECUTE definition;
 END IF;
END $$;
-- Cloud deployment trigger: SSI Training pilot.
