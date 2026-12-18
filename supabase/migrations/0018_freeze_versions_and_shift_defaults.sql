CREATE OR REPLACE FUNCTION public.prevent_locked_program_version_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (OLD.is_locked OR EXISTS(SELECT 1 FROM public.intakes WHERE program_version_id=OLD.id)) AND
 (NEW.config IS DISTINCT FROM OLD.config OR NEW.effective_from IS DISTINCT FROM OLD.effective_from OR NOT NEW.is_locked) THEN RAISE EXCEPTION 'Phiên bản đã dùng phải giữ nguyên; hãy tạo phiên bản tương lai'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.lock_intake_version() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE program_versions SET is_locked=true WHERE id=NEW.program_version_id AND NOT is_locked;RETURN NEW;
END $$;
CREATE TRIGGER intake_freezes_program AFTER INSERT ON public.intakes FOR EACH ROW EXECUTE FUNCTION public.lock_intake_version();
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.internal_clock_in()'::regprocedure) INTO definition;
 definition:=replace(definition,$from$v_config := v_membership.config -> 'attendance';$from$,$to$v_config := coalesce(v_membership.config -> 'attendance','{}'::jsonb) || coalesce((SELECT value FROM system_settings WHERE key='attendance_shift'),'{}'::jsonb);$to$);
 EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_manual_attendance(uuid,date,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,$from$SELECT config->'attendance' INTO cfg FROM program_versions WHERE id=m.program_version_id;$from$,$to$SELECT coalesce(config->'attendance','{}'::jsonb)||coalesce((SELECT value FROM system_settings WHERE key='attendance_shift'),'{}'::jsonb) INTO cfg FROM program_versions WHERE id=m.program_version_id;$to$);
 EXECUTE definition;
END $$;
