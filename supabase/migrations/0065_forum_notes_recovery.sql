-- Replies can only refer to an existing post in the same discussion.
ALTER TABLE public.discussion_posts
 ADD COLUMN parent_id uuid,
 ADD COLUMN reply_title text CHECK(length(reply_title) BETWEEN 1 AND 160),
 ADD CONSTRAINT discussion_thread_post UNIQUE(thread_id,id),
 ADD CONSTRAINT discussion_reply_parent FOREIGN KEY(thread_id,parent_id)
 REFERENCES public.discussion_posts(thread_id,id) ON DELETE CASCADE,
 ADD CONSTRAINT discussion_not_self CHECK(parent_id IS DISTINCT FROM id);
CREATE INDEX discussion_parent_idx ON public.discussion_posts(thread_id,parent_id);
CREATE TABLE public.discussion_stars (
 user_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
 thread_id uuid NOT NULL REFERENCES public.discussion_threads ON DELETE CASCADE,
 PRIMARY KEY(user_id,thread_id)
);
ALTER TABLE public.discussion_stars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.discussion_stars FROM anon,authenticated;
GRANT SELECT,INSERT,DELETE ON public.discussion_stars TO authenticated;
CREATE POLICY my_stars ON public.discussion_stars FOR ALL TO authenticated
 USING(user_id=(SELECT auth.uid()) AND (SELECT public.app_has_live_session()) AND EXISTS
 (SELECT 1 FROM public.discussion_threads t WHERE t.id=thread_id));
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR DELETE ON public.discussion_stars
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

-- Store the creation instant in starts_at for older clients, never treat it as a deadline.
ALTER TABLE public.calendar_entries
 ADD COLUMN scheduled boolean NOT NULL DEFAULT true,
 ADD COLUMN pinned boolean NOT NULL DEFAULT false,
 ADD COLUMN completed boolean NOT NULL DEFAULT false,
 ADD COLUMN category text NOT NULL DEFAULT 'Ghi chú' CHECK(category IN ('Ghi chú','Lịch học','Bài tập','Lịch thi')),
 ADD COLUMN remind_minutes integer CHECK(remind_minutes IN (5,15,30,60)),
 ADD CONSTRAINT calendar_schedule_check CHECK((scheduled OR (visibility='personal' AND remind_minutes IS NULL))
 AND (visibility='personal' OR (NOT pinned AND NOT completed AND remind_minutes IS NULL)));
CREATE POLICY calendar_update_scope ON public.calendar_entries AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(public.app_has_live_session()) WITH CHECK(course_id IS NULL OR public.app_can_access_course(course_id));
CREATE FUNCTION public.guard_calendar_visibility() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.owner_id<>OLD.owner_id OR NEW.visibility<>OLD.visibility THEN RAISE EXCEPTION 'Không thể đổi chủ sở hữu hoặc phạm vi ghi chú'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_calendar_visibility() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER calendar_visibility BEFORE UPDATE ON public.calendar_entries FOR EACH ROW EXECUTE FUNCTION public.guard_calendar_visibility();

-- Keep original statuses and independent child states. Restoring a parent never restores a separately hidden child.
CREATE TABLE public.training_shelf (
 intake_id uuid UNIQUE REFERENCES public.intakes ON DELETE CASCADE,
 course_id uuid UNIQUE REFERENCES public.courses ON DELETE CASCADE,
 state text NOT NULL CHECK(state IN ('archive','trash')),
 changed_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(intake_id,course_id)=1)
);
ALTER TABLE public.training_shelf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.training_shelf FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.training_shelf
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

CREATE FUNCTION public.training_visible(p_intake uuid,p_course uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.training_shelf s WHERE s.intake_id=p_intake OR s.course_id=p_course)
$$;
REVOKE ALL ON FUNCTION public.training_visible(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.training_visible(uuid,uuid) TO authenticated,service_role;
CREATE POLICY visible_intakes ON public.intakes AS RESTRICTIVE FOR SELECT TO authenticated USING(public.training_visible(id,NULL));
CREATE POLICY visible_courses ON public.courses AS RESTRICTIVE FOR SELECT TO authenticated USING(public.training_visible(intake_id,id));
REVOKE DELETE ON public.intakes,public.courses FROM authenticated,anon;
CREATE OR REPLACE FUNCTION public.app_can_review_course(target_course_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM courses c WHERE c.id=target_course_id
 AND training_visible(c.intake_id,c.id) AND (app_is_admin() OR app_is_assigned_mentor(c.intake_id)));
$$;
CREATE OR REPLACE FUNCTION public.app_can_access_course(target_course_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_is_active_user() AND (app_can_review_course(target_course_id) OR EXISTS(
 SELECT 1 FROM course_enrollments ce JOIN intake_memberships m ON m.id=ce.membership_id JOIN courses c ON c.id=ce.course_id
 WHERE ce.course_id=target_course_id AND ce.user_id=auth.uid() AND ce.status='active'
 AND m.user_id=auth.uid() AND m.status='Đang tham gia' AND training_visible(c.intake_id,c.id)));
$$;

CREATE FUNCTION public.guard_training_shelf() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='intakes' THEN
   IF NOT public.training_visible(NEW.id,NULL) THEN RAISE EXCEPTION 'Hãy khôi phục đợt trước khi sửa'; END IF;
 ELSE
   PERFORM 1 FROM public.intakes WHERE id=NEW.intake_id FOR KEY SHARE;
   IF NOT public.training_visible(NEW.intake_id,NEW.id) THEN RAISE EXCEPTION 'Hãy khôi phục đợt và khóa trước khi sửa'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_training_shelf() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_hidden_intake BEFORE UPDATE ON public.intakes FOR EACH ROW EXECUTE FUNCTION public.guard_training_shelf();
CREATE TRIGGER guard_hidden_course BEFORE INSERT OR UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.guard_training_shelf();

CREATE FUNCTION public.rpc_training_shelf(p_kind text,p_id uuid,p_from text,p_to text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE parent uuid; prior text; entity uuid;
BEGIN
 IF NOT (app_has_live_session() AND app_is_admin()) OR p_kind NOT IN ('course','intake') OR p_kind IS NULL OR
    p_to IS NULL OR p_to NOT IN ('active','archive','trash') THEN RAISE EXCEPTION 'Không có quyền'; END IF;
 IF p_kind='intake' THEN
   SELECT id INTO entity FROM intakes WHERE id=p_id FOR UPDATE;
 ELSE
   SELECT intake_id INTO parent FROM courses WHERE id=p_id;
   PERFORM 1 FROM intakes WHERE id=parent FOR UPDATE;
   IF NOT training_visible(parent,NULL) THEN RAISE EXCEPTION 'Khôi phục đợt trước'; END IF;
   SELECT id INTO entity FROM courses WHERE id=p_id AND intake_id=parent FOR UPDATE;
 END IF;
 IF entity IS NULL THEN RAISE EXCEPTION 'Không tìm thấy dữ liệu'; END IF;
 SELECT state INTO prior FROM training_shelf WHERE (p_kind='course' AND course_id=p_id) OR (p_kind='intake' AND intake_id=p_id);
 IF coalesce(prior,'active') IS DISTINCT FROM p_from OR p_to=p_from THEN RAISE EXCEPTION 'Trạng thái đã thay đổi, hãy tải lại'; END IF;
 IF p_to<>'active' AND EXISTS(SELECT 1 FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id
   JOIN courses c ON c.id=q.course_id WHERE a.status='Đang làm' AND
   ((p_kind='course' AND c.id=p_id) OR (p_kind='intake' AND c.intake_id=p_id))) THEN
   RAISE EXCEPTION 'Còn lượt thi đang làm, hãy chờ kết thúc';
 END IF;
 DELETE FROM training_shelf WHERE (p_kind='course' AND course_id=p_id) OR (p_kind='intake' AND intake_id=p_id);
 IF p_to<>'active' THEN
   INSERT INTO training_shelf(intake_id,course_id,state) VALUES
    (CASE WHEN p_kind='intake' THEN p_id END,CASE WHEN p_kind='course' THEN p_id END,p_to);
 END IF;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),'TRAINING_SHELF',p_kind,p_id::text,jsonb_build_object('state',p_from),jsonb_build_object('state',p_to),'Quản lý lưu trữ và thùng rác');
END $$;
CREATE FUNCTION public.training_shelf_items() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',CASE WHEN s.intake_id IS NULL THEN 'course' ELSE 'intake' END,
 'id',coalesce(s.intake_id,s.course_id),'name',coalesce(i.name,c.name),'code',coalesce(i.code,c.code),
 'blocked',NOT training_visible(c.intake_id,NULL),'state',s.state,'at',s.changed_at) ORDER BY s.changed_at DESC),'[]')
 FROM training_shelf s LEFT JOIN intakes i ON i.id=s.intake_id LEFT JOIN courses c ON c.id=s.course_id
 WHERE app_is_admin() AND app_has_live_session()
$$;
-- Only expose the display name of a visible author, not the learner directory.
CREATE FUNCTION public.forum_author(p_post uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT u.full_name FROM discussion_posts p JOIN profiles u ON u.id=p.author_id JOIN discussion_threads t ON t.id=p.thread_id
 WHERE p.id=p_post AND app_has_live_session() AND app_can_access_course(t.course_id)
$$;
REVOKE ALL ON FUNCTION public.rpc_training_shelf(text,uuid,text,text),public.training_shelf_items(),public.forum_author(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_training_shelf(text,uuid,text,text),public.training_shelf_items(),public.forum_author(uuid) TO authenticated;

DO $$
DECLARE definition text:=pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
BEGIN
 definition:=replace(definition,'SELECT * FROM public.discussion_posts ORDER BY id','SELECT p.*,public.forum_author(p.id) AS author_name FROM public.discussion_posts p ORDER BY p.created_at,p.id');
 definition:=replace(definition,'SELECT * FROM public.discussion_threads ORDER BY id','SELECT t.*,EXISTS(SELECT 1 FROM public.discussion_stars s WHERE s.thread_id=t.id) AS starred FROM public.discussion_threads t ORDER BY t.created_at DESC,t.id');
 definition:=replace(definition,'RETURN result||jsonb_build_object(', 'RETURN result||jsonb_build_object(''shelf'',public.training_shelf_items(),');
 IF definition NOT LIKE '%public.forum_author%' OR definition NOT LIKE '%public.training_shelf_items%' OR definition NOT LIKE '%public.discussion_stars%' THEN RAISE EXCEPTION 'Unexpected workspace function'; END IF;
 EXECUTE definition;
END $$;
