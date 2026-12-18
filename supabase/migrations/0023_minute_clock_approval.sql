-- Clock controls use HH:mm. A short real session may start and end in one minute.
-- Keep future/reversed-time guards, but allow a zero-minute rounded interval.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.internal_verify_attendance(uuid,integer,text,text,text,integer,text,text,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'v_out::time <= v_in::time','v_out::time < v_in::time');
 definition:=replace(definition,'Giờ ra thực tế phải sau giờ vào thực tế.','Giờ ra thực tế không được trước giờ vào thực tế.');
 EXECUTE definition;
END $$;
