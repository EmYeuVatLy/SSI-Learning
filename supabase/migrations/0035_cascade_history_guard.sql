-- Cascading deletion may clear a makeup-session FK after its original attendance
-- has already been deleted. That cleanup is not a new business event.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.log_practice_event()'::regprocedure) INTO definition;
 definition:=replace(definition,'INSERT INTO practice_event_history','IF learner IS NULL THEN RETURN NEW; END IF; INSERT INTO practice_event_history');
 EXECUTE definition;
END $$;
