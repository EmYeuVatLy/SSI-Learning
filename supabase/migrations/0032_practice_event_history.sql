CREATE TABLE public.practice_event_history(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_type text NOT NULL,entity_id uuid NOT NULL,
 course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES public.profiles(id),status text NOT NULL,content text NOT NULL,reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.practice_event_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY practice_event_read ON public.practice_event_history FOR SELECT USING(app_is_active_user() AND (learner_id=auth.uid() OR app_can_review_course(course_id)));
GRANT SELECT ON public.practice_event_history TO authenticated;
GRANT ALL ON public.practice_event_history TO service_role;
CREATE FUNCTION public.log_practice_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE learner uuid; course uuid; content text; reason text;
BEGIN
 IF TG_OP='UPDATE' AND to_jsonb(NEW)-ARRAY['updated_at'] IS NOT DISTINCT FROM to_jsonb(OLD)-ARRAY['updated_at'] THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='mentoring_tasks' THEN learner:=NEW.learner_id;course:=NEW.course_id;content:=NEW.evidence_text;reason:=NEW.feedback;
 ELSE
   SELECT a.learner_id,s.course_id INTO learner,course FROM session_attendance a JOIN training_sessions s ON s.id=a.session_id WHERE a.id=NEW.missed_attendance_id;
   content:=NEW.evidence_note;reason:=NEW.review_reason;
 END IF;
 INSERT INTO practice_event_history(entity_type,entity_id,course_id,learner_id,actor_id,status,content,reason)
 VALUES(TG_TABLE_NAME,NEW.id,course,learner,auth.uid(),NEW.status,content,reason);
 RETURN NEW;
END $$;
CREATE TRIGGER mentoring_task_events AFTER INSERT OR UPDATE ON public.mentoring_tasks FOR EACH ROW EXECUTE FUNCTION log_practice_event();
CREATE TRIGGER makeup_events AFTER INSERT OR UPDATE ON public.makeup_links FOR EACH ROW EXECUTE FUNCTION log_practice_event();
