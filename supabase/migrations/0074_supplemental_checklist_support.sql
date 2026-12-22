-- Optional course tasks are deliberately isolated from checklist_items and all KPI calculations.
CREATE TABLE public.supplemental_checklist_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 title text NOT NULL CHECK(char_length(trim(title)) BETWEEN 2 AND 160),
 instructions text NOT NULL DEFAULT '' CHECK(char_length(instructions)<=3000),
 due_on date,
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 stopped_at timestamptz
);
CREATE INDEX supplemental_rules_course ON public.supplemental_checklist_rules(course_id) WHERE enabled;
ALTER TABLE public.supplemental_checklist_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.supplemental_checklist_rules FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.supplemental_checklist_rules TO authenticated;
GRANT ALL ON public.supplemental_checklist_rules TO service_role;
CREATE POLICY supplemental_rules_read ON public.supplemental_checklist_rules FOR SELECT TO authenticated
 USING ((SELECT public.app_has_live_session()) AND public.app_can_review_course(course_id));
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.supplemental_checklist_rules
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

CREATE TABLE public.supplemental_checklist_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
 learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 title text NOT NULL CHECK(char_length(trim(title)) BETWEEN 2 AND 160),
 instructions text NOT NULL DEFAULT '' CHECK(char_length(instructions)<=3000),
 due_on date,
 status text NOT NULL DEFAULT 'Chưa nộp' CHECK(status IN ('Chưa nộp','Đã gửi','Yêu cầu sửa','Đã duyệt','Đã hủy')),
 evidence text NOT NULL DEFAULT '' CHECK(char_length(evidence)<=3000),
 evidence_file_id uuid REFERENCES public.file_objects(id) ON DELETE SET NULL,
 rule_id uuid REFERENCES public.supplemental_checklist_rules(id) ON DELETE SET NULL,
 review_note text NOT NULL DEFAULT '' CHECK(char_length(review_note)<=3000),
 reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 reviewed_at timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX supplemental_rule_once_per_learner ON public.supplemental_checklist_items(rule_id,learner_id);
CREATE INDEX supplemental_checklist_course_learner ON public.supplemental_checklist_items(course_id,learner_id);
ALTER TABLE public.supplemental_checklist_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.supplemental_checklist_items FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.supplemental_checklist_items TO authenticated;
GRANT ALL ON public.supplemental_checklist_items TO service_role;
CREATE POLICY supplemental_checklist_read ON public.supplemental_checklist_items FOR SELECT TO authenticated
 USING ((SELECT public.app_has_live_session()) AND (public.app_can_review_course(course_id)
   OR (learner_id=(SELECT auth.uid()) AND public.app_can_access_course(course_id))));
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.supplemental_checklist_items
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

-- Reuse the existing signed-URL private Storage workflow.
ALTER TABLE public.file_objects DROP CONSTRAINT file_objects_entity_type_check;
ALTER TABLE public.file_objects ADD CONSTRAINT file_objects_entity_type_check CHECK(entity_type IN
 ('material','assignment_prompt','assignment_submission','checklist_evidence','journal_evidence','task_evidence','roadmap_evidence','discussion','supplemental_evidence'));

CREATE OR REPLACE FUNCTION public.app_can_upload_file(p_type text, p_entity uuid, p_course uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT app_is_active_user() AND p_course IS NOT NULL AND CASE
 WHEN p_type='supplemental_evidence' THEN public.app_current_role()='learner' AND public.app_can_participate_course(p_course)
   AND EXISTS(SELECT 1 FROM public.supplemental_checklist_items x WHERE x.id=p_entity AND x.course_id=p_course
       AND x.learner_id=auth.uid() AND x.status IN ('Chưa nộp','Yêu cầu sửa'))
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
  f.owner_id=auth.uid()
  OR (f.entity_type='supplemental_evidence' AND f.uploaded_at IS NOT NULL
    AND app_can_review_course(f.course_id) AND EXISTS(SELECT 1 FROM supplemental_checklist_items i
      WHERE i.id=f.entity_id AND i.course_id=f.course_id AND i.learner_id=f.owner_id AND i.evidence_file_id=f.id))
  OR (f.entity_type<>'supplemental_evidence' AND (app_is_admin() OR app_can_review_course(f.course_id)))
  OR (f.entity_type='discussion' AND f.uploaded_at IS NOT NULL AND app_can_access_course(f.course_id)
      AND EXISTS(SELECT 1 FROM discussion_posts p JOIN discussion_threads t ON p.thread_id=t.id
        WHERE p.attachment_id=f.id AND t.course_id=f.course_id AND p.author_id=f.owner_id))
  OR (f.entity_type IN ('material','assignment_prompt') AND app_can_access_course(f.course_id))));
$function$;

CREATE FUNCTION public.rpc_list_supplemental_checklist(p_course uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NOT public.app_has_live_session() OR NOT public.app_can_access_course(p_course) THEN
   RAISE EXCEPTION 'FORBIDDEN'; END IF;
 RETURN jsonb_build_object(
  'items',coalesce((SELECT jsonb_agg(to_jsonb(i)||jsonb_build_object('evidence_file_name',f.original_name) ORDER BY i.created_at DESC,i.id)
   FROM public.supplemental_checklist_items i LEFT JOIN public.file_objects f ON f.id=i.evidence_file_id
   WHERE i.course_id=p_course),'[]'::jsonb),
  'rules',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id)
   FROM public.supplemental_checklist_rules r WHERE r.course_id=p_course),'[]'::jsonb));
END $$;

-- Serialize rule changes and enrollment assignment using the existing workspace
-- revision row, which enrollment/membership writes already lock. This keeps the
-- trigger/creation race safe without introducing a second, conflicting course lock.
CREATE FUNCTION public.rpc_create_supplemental_checklist(p_course uuid,p_learners uuid[],p_title text,p_instructions text,p_due_on date,p_auto_assign boolean DEFAULT false) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ids uuid[]; created jsonb; rule uuid;
BEGIN
 IF NOT public.app_has_live_session() OR NOT public.app_can_review_course(p_course)
   OR public.app_current_role() NOT IN ('admin','mentor') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 PERFORM 1 FROM public.workspace_revision WHERE singleton FOR UPDATE;
 PERFORM 1 FROM public.courses WHERE id=p_course AND status='Đang mở';
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF;
 IF p_auto_assign IS NULL OR coalesce(char_length(trim(p_title)),0) NOT BETWEEN 2 AND 160
   OR char_length(coalesce(p_instructions,''))>3000 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
 IF p_auto_assign THEN
   -- Resolve ALL eligible learners on the server, never trust a stale browser roster.
   IF coalesce(cardinality(p_learners),0)<>0 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
   INSERT INTO public.supplemental_checklist_rules(course_id,created_by,title,instructions,due_on)
   VALUES(p_course,auth.uid(),trim(p_title),coalesce(trim(p_instructions),''),p_due_on) RETURNING id INTO rule;
   SELECT coalesce(array_agg(DISTINCT e.user_id),'{}'::uuid[]) INTO ids
    FROM public.course_enrollments e
    JOIN public.courses c ON c.id=e.course_id
    JOIN public.intake_memberships m ON m.id=e.membership_id AND m.user_id=e.user_id AND m.intake_id=c.intake_id
    JOIN public.profiles p ON p.id=e.user_id
    WHERE e.course_id=p_course AND e.status='active' AND m.status='Đang tham gia'
      AND p.role='learner' AND p.account_status='active';
 ELSE
   IF coalesce(cardinality(p_learners),0) NOT BETWEEN 1 AND 200 OR array_position(p_learners,NULL) IS NOT NULL
   THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
   SELECT array_agg(DISTINCT x) INTO ids FROM unnest(p_learners) x;
   IF EXISTS (
    SELECT 1 FROM unnest(ids) AS requested(learner_id)
    WHERE NOT EXISTS (
     SELECT 1 FROM public.course_enrollments e
     JOIN public.courses c ON c.id=e.course_id
     JOIN public.intake_memberships m ON m.id=e.membership_id AND m.user_id=e.user_id AND m.intake_id=c.intake_id
     JOIN public.profiles p ON p.id=e.user_id
     WHERE e.course_id=p_course AND e.user_id=requested.learner_id AND e.status='active'
       AND m.status='Đang tham gia' AND p.role='learner' AND p.account_status='active'
    )
   ) THEN RAISE EXCEPTION 'INVALID_ENROLLMENT'; END IF;
 END IF;
 WITH inserted AS (
  INSERT INTO public.supplemental_checklist_items(course_id,learner_id,created_by,title,instructions,due_on,rule_id)
   SELECT p_course,x,auth.uid(),trim(p_title),coalesce(trim(p_instructions),''),p_due_on,rule FROM unnest(ids) x
   ON CONFLICT(rule_id,learner_id) DO NOTHING RETURNING *
 ) SELECT coalesce(jsonb_agg(to_jsonb(inserted)),'[]'::jsonb) INTO created FROM inserted;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
  VALUES(auth.uid(),'CREATE_SUPPLEMENTAL_CHECKLIST','course',p_course::text,
   jsonb_build_object('count',cardinality(ids),'autoAssign',p_auto_assign,'ruleId',rule),'Giao checklist bổ sung (không tính KPI)');
 RETURN created;
END $$;

CREATE FUNCTION public.assign_supplemental_on_enrollment() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status<>'active' THEN RETURN NEW; END IF;
 -- One item per rule/learner even if an enrollment is suspended and reactivated.
 PERFORM 1 FROM public.workspace_revision WHERE singleton FOR UPDATE;
 PERFORM 1 FROM public.courses WHERE id=NEW.course_id AND status='Đang mở'
   AND public.training_visible(intake_id,id);
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.intake_memberships m JOIN public.profiles p ON p.id=m.user_id
   JOIN public.courses c ON c.id=NEW.course_id AND c.intake_id=m.intake_id
   WHERE m.id=NEW.membership_id AND m.user_id=NEW.user_id AND m.status='Đang tham gia'
     AND p.role='learner' AND p.account_status='active') THEN RETURN NEW; END IF;
 INSERT INTO public.supplemental_checklist_items(course_id,learner_id,created_by,title,instructions,due_on,rule_id)
  SELECT r.course_id,NEW.user_id,r.created_by,r.title,r.instructions,r.due_on,r.id
  FROM public.supplemental_checklist_rules r WHERE r.course_id=NEW.course_id AND r.enabled
  ON CONFLICT(rule_id,learner_id) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_supplemental_on_enrollment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER assign_supplemental_checklist AFTER INSERT OR UPDATE OF status,membership_id ON public.course_enrollments
 FOR EACH ROW EXECUTE FUNCTION public.assign_supplemental_on_enrollment();

CREATE FUNCTION public.rpc_stop_supplemental_rule(p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rule public.supplemental_checklist_rules;
BEGIN
 IF NOT public.app_has_live_session() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 SELECT * INTO rule FROM public.supplemental_checklist_rules WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 IF NOT public.app_can_review_course(rule.course_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 PERFORM 1 FROM public.workspace_revision WHERE singleton FOR UPDATE;
 UPDATE public.supplemental_checklist_rules SET enabled=false,stopped_at=now() WHERE id=p_id AND enabled RETURNING * INTO rule;
 IF NOT FOUND THEN SELECT * INTO rule FROM public.supplemental_checklist_rules WHERE id=p_id; RETURN to_jsonb(rule); END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,reason)
 VALUES(auth.uid(),'STOP_SUPPLEMENTAL_AUTO_ASSIGN','supplemental_rule',p_id::text,'Dừng tự động giao checklist cho học viên mới');
 RETURN to_jsonb(rule);
END $$;

CREATE FUNCTION public.rpc_transition_supplemental_checklist(p_id uuid,p_expected integer,p_action text,p_note text,p_file_id uuid DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item public.supplemental_checklist_items; next_status text; previous_status text;
BEGIN
 IF NOT public.app_has_live_session() OR NOT public.app_is_active_user() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 SELECT * INTO item FROM public.supplemental_checklist_items WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 IF p_action='submit' THEN
   IF public.app_current_role()<>'learner' OR item.learner_id<>auth.uid()
     OR NOT public.app_can_participate_course(item.course_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 ELSE
   IF public.app_current_role() NOT IN ('admin','mentor') OR NOT public.app_can_review_course(item.course_id)
     OR item.learner_id=auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 END IF;
 IF item.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 IF char_length(coalesce(trim(p_note),''))>3000 OR (coalesce(char_length(trim(p_note)),0)<3 AND (p_action<>'submit' OR p_file_id IS NULL))
   OR (p_action<>'submit' AND p_file_id IS NOT NULL) THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
 IF p_file_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.file_objects f WHERE f.id=p_file_id
   AND f.entity_type='supplemental_evidence' AND f.entity_id=item.id AND f.course_id=item.course_id
   AND f.owner_id=item.learner_id AND f.uploaded_at IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_FILE'; END IF;
 previous_status:=item.status;
 CASE p_action
 WHEN 'submit' THEN
   IF item.status NOT IN ('Chưa nộp','Yêu cầu sửa') THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF;
   next_status:='Đã gửi';
 WHEN 'approve' THEN IF item.status<>'Đã gửi' THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF; next_status:='Đã duyệt';
 WHEN 'return' THEN IF item.status<>'Đã gửi' THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF; next_status:='Yêu cầu sửa';
 WHEN 'cancel' THEN IF item.status<>'Chưa nộp' THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF; next_status:='Đã hủy';
 ELSE RAISE EXCEPTION 'VALIDATION_ERROR';
 END CASE;
 UPDATE public.supplemental_checklist_items
 SET status=next_status,
 evidence=CASE WHEN p_action='submit' THEN coalesce(trim(p_note),'') ELSE evidence END,
 evidence_file_id=CASE WHEN p_action='submit' THEN p_file_id ELSE evidence_file_id END,
 review_note=CASE WHEN p_action='submit' THEN '' ELSE trim(p_note) END,
 reviewed_by=CASE WHEN p_action='submit' THEN NULL ELSE auth.uid() END,
 reviewed_at=CASE WHEN p_action='submit' THEN NULL ELSE now() END,
 revision=revision+1,updated_at=now() WHERE id=p_id RETURNING * INTO item;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),'TRANSITION_SUPPLEMENTAL_CHECKLIST','supplemental_checklist',p_id::text,
 jsonb_build_object('status',previous_status),jsonb_build_object('status',next_status,'revision',item.revision),'Cập nhật checklist bổ sung');
 RETURN to_jsonb(item);
END $$;

-- Support tickets retain their existing owner, category and status fields.
ALTER TABLE public.support_tickets ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>0);
CREATE TABLE public.support_ticket_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 from_status text NOT NULL CHECK(from_status IN ('Đã tiếp nhận','Đang xử lý','Đã đóng')),
 to_status text NOT NULL CHECK(to_status IN ('Đã tiếp nhận','Đang xử lý','Đã đóng')),
 message text NOT NULL CHECK(char_length(trim(message)) BETWEEN 3 AND 3000),
 revision integer NOT NULL CHECK(revision>1),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(ticket_id,revision)
);
ALTER TABLE public.support_ticket_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_ticket_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.support_ticket_events TO authenticated;
GRANT ALL ON public.support_ticket_events TO service_role;
CREATE POLICY support_events_read ON public.support_ticket_events FOR SELECT TO authenticated
 USING ((SELECT public.app_has_live_session()) AND EXISTS(
   SELECT 1 FROM public.support_tickets t WHERE t.id=ticket_id
     AND (t.user_id=(SELECT auth.uid()) OR (SELECT public.app_is_admin()))));
-- Prevent bypassing the transition RPC through direct PostgREST insert or update.
-- Migration 0057 consolidates the original insert policy into ssi_insert.
-- Remove both names so no older permissive INSERT policy can bypass this one.
DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
DROP POLICY IF EXISTS ssi_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.app_has_live_session()) AND (SELECT public.app_is_active_user()) AND public.app_current_role()='learner' AND user_id=(SELECT auth.uid()) AND status='Đã tiếp nhận' AND revision=1);
REVOKE UPDATE,DELETE ON public.support_tickets FROM authenticated,anon;
CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.support_ticket_events
 FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision();

CREATE FUNCTION public.rpc_get_support_ticket(p_id uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE ticket public.support_tickets;
BEGIN
 IF NOT public.app_has_live_session() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 SELECT * INTO ticket FROM public.support_tickets WHERE id=p_id AND (user_id=auth.uid() OR public.app_is_admin());
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 RETURN jsonb_build_object('ticket',to_jsonb(ticket),'events',coalesce((
  SELECT jsonb_agg(to_jsonb(e) ORDER BY e.revision) FROM public.support_ticket_events e WHERE e.ticket_id=p_id
 ),'[]'::jsonb));
END $$;

CREATE FUNCTION public.rpc_transition_support_ticket(p_id uuid,p_expected integer,p_status text,p_message text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ticket public.support_tickets; previous_status text;
BEGIN
 IF NOT public.app_has_live_session() OR NOT public.app_is_admin() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('Đang xử lý','Đã đóng')
   OR coalesce(char_length(trim(p_message)),0) NOT BETWEEN 3 AND 3000 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
 SELECT * INTO ticket FROM public.support_tickets WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 IF ticket.revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CONFLICT_REVISION'; END IF;
 IF ticket.status='Đã đóng' AND p_status<>'Đang xử lý' THEN RAISE EXCEPTION 'INVALID_TRANSITION'; END IF;
 previous_status:=ticket.status;
 UPDATE public.support_tickets SET status=p_status,revision=revision+1 WHERE id=p_id RETURNING * INTO ticket;
 INSERT INTO public.support_ticket_events(ticket_id,actor_id,from_status,to_status,message,revision)
 VALUES(p_id,auth.uid(),previous_status,p_status,trim(p_message),ticket.revision);
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason)
 VALUES(auth.uid(),'TRANSITION_SUPPORT_TICKET','support_ticket',p_id::text,jsonb_build_object('status',previous_status),
 jsonb_build_object('status',p_status,'revision',ticket.revision),'Phản hồi yêu cầu hỗ trợ');
 RETURN to_jsonb(ticket);
END $$;
REVOKE ALL ON FUNCTION public.rpc_list_supplemental_checklist(uuid),public.rpc_create_supplemental_checklist(uuid,uuid[],text,text,date,boolean),public.rpc_stop_supplemental_rule(uuid),
 public.rpc_transition_supplemental_checklist(uuid,integer,text,text,uuid),public.rpc_get_support_ticket(uuid),
 public.rpc_transition_support_ticket(uuid,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_list_supplemental_checklist(uuid),public.rpc_create_supplemental_checklist(uuid,uuid[],text,text,date,boolean),public.rpc_stop_supplemental_rule(uuid),
 public.rpc_transition_supplemental_checklist(uuid,integer,text,text,uuid),public.rpc_get_support_ticket(uuid),
 public.rpc_transition_support_ticket(uuid,integer,text,text) TO authenticated;
