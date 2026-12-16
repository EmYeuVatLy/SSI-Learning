
-- A primary internship continues to drive attendance. Additional course memberships
-- remain active independently and never withdraw existing enrollments.
DO $$
DECLARE d text:=pg_get_functiondef('public.rpc_bulk_enroll_course(uuid,uuid[])'::regprocedure);
BEGIN
 d:=replace(d,'IF EXISTS(SELECT 1 FROM intake_memberships WHERE user_id=uid AND is_current AND status=''Đang tham gia'') THEN RAISE EXCEPTION ''Đang thuộc đợt khác; cần thao tác chuyển đợt rõ ràng''; END IF;','');
 d:=replace(d,'internship_start_date,training_start_date,roadmap_start_date)','internship_start_date,training_start_date,roadmap_start_date,is_current)');
 d:=replace(d,'VALUES(uid,i.id,i.program_version_id,i.start_date,i.start_date,i.start_date)',
 'VALUES(uid,i.id,i.program_version_id,i.start_date,i.start_date,i.start_date,NOT EXISTS(SELECT 1 FROM intake_memberships WHERE user_id=uid AND is_current))');
 d:=replace(d,'ON CONFLICT(membership_id,item_order)','ON CONFLICT(membership_id,course_id,item_order)');
 d:=replace(d,'SELECT * INTO c FROM courses WHERE id=p_course_id;',
 'SELECT * INTO c FROM courses WHERE id=p_course_id AND public.training_visible(intake_id,id) FOR KEY SHARE;');
 d:=replace(d,'IF NOT app_is_admin() THEN','IF NOT app_has_live_session() OR NOT app_is_admin() THEN');
 IF d LIKE '%Đang thuộc đợt khác%' OR d NOT LIKE '%roadmap_start_date,is_current%' THEN RAISE EXCEPTION 'Unexpected enrollment function'; END IF;
 EXECUTE d;
END $$;
ALTER TABLE public.checklist_items DROP CONSTRAINT checklist_items_membership_id_item_order_key;
ALTER TABLE public.checklist_items ADD CONSTRAINT checklist_items_membership_course_order UNIQUE(membership_id,course_id,item_order);
DO $$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.guard_practice_scope()'::regprocedure);
 EXECUTE replace(d,'status=''Đang tham gia'' AND is_current','status=''Đang tham gia''');
 d:=pg_get_functiondef('public.rpc_update_membership(uuid,integer,jsonb)'::regprocedure);
 EXECUTE replace(d,'new_status=''Đang tham gia'' AND m.is_current','new_status=''Đang tham gia''');
END $$;

-- Per-viewer inbox state. Business rows and reporting snapshots stay intact.
CREATE TABLE public.inbox_states (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('notification','journal','checklist','mentoring_task','makeup')),
 item_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('archive','trash')),
 changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,kind,item_id)
);
ALTER TABLE public.inbox_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inbox_states FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.inbox_states TO authenticated;
CREATE POLICY own_inbox ON public.inbox_states FOR SELECT TO authenticated
 USING(user_id=(SELECT auth.uid()) AND (SELECT public.app_has_live_session()));
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.inbox_states
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();
CREATE FUNCTION public.rpc_set_inbox(p_kind text,p_id uuid,p_state text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE course uuid; allowed boolean:=false;
BEGIN
 IF NOT public.app_has_live_session() OR NOT public.app_is_active_user() THEN RAISE EXCEPTION 'Không có quyền'; END IF;
 IF p_state IS NULL OR p_state NOT IN ('active','archive','trash') THEN RAISE EXCEPTION 'Trạng thái không hợp lệ'; END IF;
 CASE p_kind
 WHEN 'notification' THEN
   SELECT true INTO allowed FROM public.notifications WHERE id=p_id AND recipient_id=auth.uid() FOR KEY SHARE;
 WHEN 'journal' THEN SELECT course_id INTO course FROM public.weekly_journals WHERE id=p_id FOR UPDATE;
 WHEN 'checklist' THEN SELECT course_id INTO course FROM public.checklist_items WHERE id=p_id FOR UPDATE;
 WHEN 'mentoring_task' THEN SELECT course_id INTO course FROM public.mentoring_tasks WHERE id=p_id FOR UPDATE;
 WHEN 'makeup' THEN
   PERFORM 1 FROM public.makeup_links WHERE id=p_id FOR UPDATE;
   SELECT s.course_id INTO course FROM public.makeup_links m JOIN public.session_attendance a ON a.id=m.missed_attendance_id JOIN public.training_sessions s ON s.id=a.session_id WHERE m.id=p_id;
 ELSE RAISE EXCEPTION 'Loại hồ sơ không hợp lệ';
 END CASE;
 IF p_kind<>'notification' THEN allowed:=public.app_can_review_course(course); END IF;
 IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Không có quyền với hồ sơ'; END IF;
 DELETE FROM public.inbox_states WHERE user_id=auth.uid() AND kind=p_kind AND item_id=p_id;
 IF p_state<>'active' THEN INSERT INTO public.inbox_states(user_id,kind,item_id,state) VALUES(auth.uid(),p_kind,p_id,p_state); END IF;
END $$;
REVOKE ALL ON FUNCTION public.rpc_set_inbox(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_set_inbox(text,uuid,text) TO authenticated;
-- A changed/resubmitted record returns to every reviewer's active list.
CREATE FUNCTION public.reopen_updated_inbox() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM public.inbox_states WHERE kind=TG_ARGV[0] AND item_id=NEW.id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.reopen_updated_inbox() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER reopen_inbox AFTER UPDATE ON public.weekly_journals FOR EACH ROW EXECUTE FUNCTION public.reopen_updated_inbox('journal');
CREATE TRIGGER reopen_inbox AFTER UPDATE ON public.checklist_items FOR EACH ROW EXECUTE FUNCTION public.reopen_updated_inbox('checklist');
CREATE TRIGGER reopen_inbox AFTER UPDATE ON public.mentoring_tasks FOR EACH ROW EXECUTE FUNCTION public.reopen_updated_inbox('mentoring_task');
CREATE TRIGGER reopen_inbox AFTER UPDATE ON public.makeup_links FOR EACH ROW EXECUTE FUNCTION public.reopen_updated_inbox('makeup');
DO $$
DECLARE d text:=pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
BEGIN
 d:=replace(d,'RETURN result||jsonb_build_object(','RETURN result||jsonb_build_object(''inboxStates'',coalesce((SELECT jsonb_agg(s) FROM public.inbox_states s),''[]''::jsonb),');
 IF d NOT LIKE '%public.inbox_states%' THEN RAISE EXCEPTION 'Unexpected workspace'; END IF;
 EXECUTE d;
END $$;
