DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.guard_practice_scope()'::regprocedure) INTO definition;
 definition:=replace(definition,'BEGIN','BEGIN
 IF TG_OP=''UPDATE'' AND TG_TABLE_NAME<>''session_attendance'' THEN
   IF NEW.course_id IS NULL AND OLD.course_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM courses WHERE id=OLD.course_id) THEN RETURN NEW; END IF;
 END IF;');
 EXECUTE definition;
END $$;
