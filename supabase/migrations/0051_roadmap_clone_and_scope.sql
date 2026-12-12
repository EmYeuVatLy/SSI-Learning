DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_clone_intake(uuid,text,text,date,date)'::regprocedure) INTO definition;
 definition:=replace(definition,'pass_score,completion_criteria,artwork_variant,created_by)','pass_score,completion_criteria,artwork_variant,created_by,roadmap)');
 definition:=replace(definition,'old_course.artwork_variant,auth.uid())','old_course.artwork_variant,auth.uid(),old_course.roadmap)');
 -- Phase IDs are course-local stable strings. Copy the configured phases,
 -- without copying their submissions or files.
 EXECUTE definition;
 SELECT pg_get_functiondef('public.app_course_roadmap(uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'WHERE c.id=p_course','WHERE c.id=p_course AND app_can_access_course(c.id)');EXECUTE definition;
END $$;
