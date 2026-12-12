-- Admin assigns work to mentors separately from trainee assignments.
CREATE TABLE public.mentor_work_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 intake_id uuid NOT NULL REFERENCES public.intakes(id),
 course_id uuid NOT NULL REFERENCES public.courses(id),
 mentor_id uuid NOT NULL REFERENCES public.profiles(id),
 assigned_by uuid NOT NULL REFERENCES public.profiles(id),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 160),
 description text NOT NULL DEFAULT '',
 due_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'Đã giao' CHECK (status IN ('Đã giao','Đã báo cáo','Yêu cầu sửa','Đã duyệt')),
 evidence_text text NOT NULL DEFAULT '',
 review_note text NOT NULL DEFAULT '',
 submitted_at timestamptz,
 reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mentor_work_scope ON public.mentor_work_tasks(mentor_id,intake_id,due_at);
ALTER TABLE public.mentor_work_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY mentor_work_read ON public.mentor_work_tasks FOR SELECT USING(app_is_active_user() AND (app_is_admin() OR (mentor_id=auth.uid() AND app_is_assigned_mentor(intake_id))));
CREATE POLICY mentor_work_admin_insert ON public.mentor_work_tasks FOR INSERT WITH CHECK(app_is_active_user() AND app_is_admin() AND assigned_by=auth.uid() AND EXISTS(SELECT 1 FROM intakes i JOIN courses c ON c.intake_id=i.id WHERE i.id=intake_id AND c.id=course_id) AND EXISTS(SELECT 1 FROM profiles p JOIN intake_mentors im ON im.mentor_id=p.id AND im.intake_id=intake_id AND im.is_active WHERE p.id=mentor_id AND p.role='mentor' AND p.account_status='active' AND p.archived_at IS NULL));
CREATE POLICY mentor_work_update ON public.mentor_work_tasks FOR UPDATE USING(app_is_active_user() AND (app_is_admin() OR (mentor_id=auth.uid() AND app_is_assigned_mentor(intake_id)))) WITH CHECK(app_is_active_user() AND (app_is_admin() OR (mentor_id=auth.uid() AND app_is_assigned_mentor(intake_id))));
CREATE FUNCTION public.guard_mentor_work() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF current_user='postgres' OR auth.role()='service_role' THEN RETURN NEW; END IF;
 IF app_is_admin() THEN RETURN NEW; END IF;
 IF TG_OP<>'UPDATE' OR NEW.mentor_id<>auth.uid() OR OLD.mentor_id<>auth.uid() OR OLD.status NOT IN ('Đã giao','Yêu cầu sửa') OR NEW.status<>'Đã báo cáo' OR length(btrim(NEW.evidence_text))<2 THEN RAISE EXCEPTION 'Mentor chỉ được báo cáo công việc được giao'; END IF;
 IF (to_jsonb(NEW)-ARRAY['status','evidence_text','submitted_at','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','evidence_text','submitted_at','updated_at']) THEN RAISE EXCEPTION 'Không được đổi nội dung hoặc tự duyệt'; END IF;
 NEW.submitted_at:=now();NEW.updated_at:=now();
 RETURN NEW;
END $$;
CREATE TRIGGER guard_mentor_work_update BEFORE UPDATE ON public.mentor_work_tasks FOR EACH ROW EXECUTE FUNCTION public.guard_mentor_work();
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,
  '(''mentoringTasks'',''SELECT * FROM public.mentoring_tasks ORDER BY id''),',
  '(''mentoringTasks'',''SELECT * FROM public.mentoring_tasks ORDER BY id''),(''mentorWorkTasks'',''SELECT * FROM public.mentor_work_tasks ORDER BY id''),');
 definition:=replace(definition,
  'ELSIF source.name=''mentoringMeetings'' THEN',
  'ELSIF source.name=''mentorWorkTasks'' THEN source.query:=''SELECT * FROM public.mentor_work_tasks WHERE mentor_id=(SELECT auth.uid()) ORDER BY id''; ELSIF source.name=''mentoringMeetings'' THEN');
 EXECUTE definition;
END $$;
