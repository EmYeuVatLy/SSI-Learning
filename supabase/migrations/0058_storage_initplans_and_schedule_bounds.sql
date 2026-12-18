-- Same predicates and roles; only caller identity checks become initplans.
DO $$ DECLARE p record;expr text;check_expr text;fn text;BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='storage' AND policyname IN('ssi_private_storage_insert','ssi_private_storage_select') LOOP
  expr:=p.qual;check_expr:=p.with_check;
  FOREACH fn IN ARRAY ARRAY['auth.uid()','app_is_active_user()','public.app_is_active_user()'] LOOP
   IF fn='app_is_active_user()' THEN
    expr:=regexp_replace(expr,'(?<![a-zA-Z0-9_.])app_is_active_user\(\)','(SELECT app_is_active_user())','g');check_expr:=regexp_replace(check_expr,'(?<![a-zA-Z0-9_.])app_is_active_user\(\)','(SELECT app_is_active_user())','g');
   ELSE expr:=replace(expr,fn,'(SELECT '||fn||')');check_expr:=replace(check_expr,fn,'(SELECT '||fn||')');END IF;
  END LOOP;
  IF expr IS NOT NULL THEN EXECUTE format('ALTER POLICY %I ON storage.%I USING (%s)',p.policyname,p.tablename,expr);END IF;
  IF check_expr IS NOT NULL THEN EXECUTE format('ALTER POLICY %I ON storage.%I WITH CHECK (%s)',p.policyname,p.tablename,check_expr);END IF;
 END LOOP;
END $$;
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('public.rpc_request_work_schedule(uuid,integer[],date,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF p_effective_from IS NULL OR','IF NOT public.app_valid_work_period(m.user_id,m.intake_id,p_effective_from) OR p_effective_from IS NULL OR');EXECUTE definition;
 SELECT pg_get_functiondef('public.rpc_review_work_schedule(uuid,integer,text,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'IF NOT m.is_current OR','IF NOT public.app_valid_work_period(r.learner_id,r.intake_id,apply_from) OR NOT m.is_current OR');EXECUTE definition;
END $$;
