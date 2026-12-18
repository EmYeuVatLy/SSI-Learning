ALTER TABLE public.courses ADD COLUMN roadmap jsonb;

CREATE FUNCTION public.app_course_roadmap(p_course uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(c.roadmap,(SELECT jsonb_agg(jsonb_build_object(
  'id',c.id::text||'-rm-'||(phase->>'order'),'weekLabel',phase->>'weekLabel',
  'title',phase->>'title','targetOutcome',phase->>'targetOutcome','status','Sắp tới') ORDER BY (phase->>'order')::integer)
  FROM jsonb_array_elements(v.config->'templates'->'roadmapPhases') phase),'[]'::jsonb)
 FROM courses c JOIN intakes i ON i.id=c.intake_id JOIN program_versions v ON v.id=i.program_version_id WHERE c.id=p_course
$$;
REVOKE ALL ON FUNCTION public.app_course_roadmap(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_course_roadmap(uuid) TO authenticated,service_role;

CREATE TABLE public.roadmap_submissions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 phase_id text NOT NULL,
 learner_id uuid NOT NULL REFERENCES profiles(id),
 content text NOT NULL DEFAULT '',
 attachments jsonb NOT NULL DEFAULT '[]',
 status text NOT NULL DEFAULT 'Đã nộp' CHECK(status IN ('Đã nộp','Đã duyệt','Yêu cầu sửa')),
 feedback text NOT NULL DEFAULT '',
 reviewed_by uuid REFERENCES profiles(id),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(course_id,phase_id,learner_id)
);
ALTER TABLE public.roadmap_submissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.roadmap_submissions TO authenticated;
GRANT ALL ON public.roadmap_submissions TO service_role;
CREATE POLICY roadmap_read ON public.roadmap_submissions FOR SELECT USING(app_can_access_course(course_id) AND (learner_id=auth.uid() OR app_can_review_course(course_id)));
CREATE POLICY roadmap_insert ON public.roadmap_submissions FOR INSERT WITH CHECK(app_current_role()='learner' AND learner_id=auth.uid() AND app_can_access_course(course_id));
CREATE POLICY roadmap_update ON public.roadmap_submissions FOR UPDATE USING(app_can_access_course(course_id) AND (learner_id=auth.uid() OR app_can_review_course(course_id))) WITH CHECK(app_can_access_course(course_id) AND (learner_id=auth.uid() OR app_can_review_course(course_id)));
CREATE FUNCTION public.guard_roadmap_submission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(app_course_roadmap(NEW.course_id)) p WHERE p->>'id'=NEW.phase_id) THEN RAISE EXCEPTION 'Giai đoạn không thuộc lộ trình khóa học'; END IF;
 IF TG_OP='UPDATE' AND (NEW.course_id<>OLD.course_id OR NEW.phase_id<>OLD.phase_id OR NEW.learner_id<>OLD.learner_id) THEN RAISE EXCEPTION 'Không đổi chủ sở hữu bài nộp'; END IF;
 IF NOT (current_user='postgres' AND auth.uid() IS NULL) AND auth.role()<>'service_role' THEN
  IF app_can_review_course(NEW.course_id) AND NEW.learner_id<>auth.uid() THEN
   IF TG_OP<>'UPDATE' OR NEW.status NOT IN ('Đã duyệt','Yêu cầu sửa') OR NEW.content<>OLD.content OR NEW.attachments<>OLD.attachments THEN RAISE EXCEPTION 'Chỉ được nhận xét/duyệt bài học viên'; END IF;
   NEW.reviewed_by:=auth.uid();
  ELSE
   IF NEW.learner_id<>auth.uid() OR app_current_role()<>'learner' OR NEW.status<>'Đã nộp' OR NEW.feedback<>'' OR NEW.reviewed_by IS NOT NULL THEN RAISE EXCEPTION 'Không được tự duyệt bài lộ trình'; END IF;
   IF TG_OP='UPDATE' AND OLD.status<>'Yêu cầu sửa' THEN RAISE EXCEPTION 'Cần yêu cầu sửa để nộp lại'; END IF;
   IF length(btrim(NEW.content))=0 AND jsonb_array_length(NEW.attachments)=0 THEN RAISE EXCEPTION 'Cần nội dung hoặc tệp bài nộp'; END IF;
   NEW.submitted_at:=now();
  END IF;
 END IF;
 IF jsonb_typeof(NEW.attachments)<>'array' OR jsonb_array_length(NEW.attachments)>10 THEN RAISE EXCEPTION 'Tối đa 10 tệp'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.attachments) a WHERE NOT EXISTS(SELECT 1 FROM file_objects f WHERE f.id::text=a->>'fileId' AND f.owner_id=NEW.learner_id AND f.course_id=NEW.course_id AND f.entity_type='roadmap_evidence' AND f.entity_id=NEW.course_id AND f.uploaded_at IS NOT NULL)) THEN RAISE EXCEPTION 'Tệp không thuộc bài nộp hoặc chưa tải xong'; END IF;
 NEW.updated_at:=now();RETURN NEW;
END $$;
CREATE TRIGGER roadmap_submission_guard BEFORE INSERT OR UPDATE ON public.roadmap_submissions FOR EACH ROW EXECUTE FUNCTION public.guard_roadmap_submission();

CREATE TABLE public.calendar_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES profiles(id),
 course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
 visibility text NOT NULL CHECK(visibility IN ('course','personal')),
 kind text NOT NULL CHECK(kind IN ('Lịch học','Hoạt động','Ghi chú')),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 2 AND 160),
 content text NOT NULL DEFAULT '',
 starts_at timestamptz NOT NULL,
 location text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(visibility='personal' OR course_id IS NOT NULL)
);
ALTER TABLE public.calendar_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.calendar_entries TO authenticated;
GRANT ALL ON public.calendar_entries TO service_role;
CREATE POLICY calendar_read ON public.calendar_entries FOR SELECT USING(app_is_active_user() AND ((visibility='personal' AND owner_id=auth.uid()) OR (visibility='course' AND app_can_access_course(course_id))));
CREATE POLICY calendar_insert ON public.calendar_entries FOR INSERT WITH CHECK(app_is_active_user() AND owner_id=auth.uid() AND ((visibility='personal' AND app_current_role()<>'manager' AND (course_id IS NULL OR app_can_access_course(course_id))) OR (visibility='course' AND app_can_review_course(course_id))));
CREATE POLICY calendar_update ON public.calendar_entries FOR UPDATE USING(app_is_active_user() AND ((visibility='personal' AND owner_id=auth.uid()) OR (visibility='course' AND app_can_review_course(course_id)))) WITH CHECK(app_is_active_user() AND ((visibility='personal' AND owner_id=auth.uid()) OR (visibility='course' AND app_can_review_course(course_id))));
CREATE POLICY calendar_delete ON public.calendar_entries FOR DELETE USING(app_is_active_user() AND ((visibility='personal' AND owner_id=auth.uid()) OR (visibility='course' AND app_can_review_course(course_id))));

DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.app_can_upload_file(text,uuid,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'WHEN p_type=''assignment_submission''',
  'WHEN p_type=''roadmap_evidence'' THEN p_entity=p_course AND app_current_role()=''learner'' AND app_can_access_course(p_course) WHEN p_type=''assignment_submission''');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'(''courses'',''SELECT * FROM public.courses ORDER BY id''),',
  '(''courses'',''SELECT * FROM public.courses ORDER BY id''),(''roadmapSubmissions'',''SELECT * FROM public.roadmap_submissions ORDER BY id''),(''calendarEntries'',''SELECT * FROM public.calendar_entries ORDER BY starts_at,id''),');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_set_intake_mentor(uuid,uuid,boolean,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'role=''mentor''','role IN (''admin'',''mentor'') AND archived_at IS NULL');EXECUTE definition;
END $$;
UPDATE storage.buckets SET allowed_mime_types=NULL WHERE id='ssi-private-files';
