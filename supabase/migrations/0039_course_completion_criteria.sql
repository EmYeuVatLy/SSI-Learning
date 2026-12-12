DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_create_course(jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'artwork_variant,created_by)','artwork_variant,created_by,completion_criteria)');
 definition:=replace(definition,'p_input->>''artworkVariant'',auth.uid())',
 'p_input->>''artworkVariant'',auth.uid(),coalesce(p_input->''completionCriteria'',''{"minMaterialPercent":80,"minAttendancePercent":85,"requireChecklistApproved":true}''::jsonb))');
 EXECUTE definition;
END $$;
