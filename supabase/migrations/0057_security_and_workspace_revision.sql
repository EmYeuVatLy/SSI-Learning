ALTER FUNCTION public.prevent_locked_program_version_update() SET search_path=public,pg_temp;
ALTER FUNCTION public.app_valid_evidence_links(jsonb) SET search_path=public,pg_temp;
-- Preserve authenticated RPC/helper access intentionally; remove anonymous and
-- PUBLIC execution. Trigger functions and internal implementations stay private.
DO $$ DECLARE f record; needs_auth boolean; BEGIN
 FOR f IN SELECT p.oid,p.proname,p.prorettype,p.oid::regprocedure AS signature FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prosecdef LOOP
  needs_auth:=has_function_privilege('authenticated',f.oid,'EXECUTE');
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon',f.signature);
  IF needs_auth AND f.prorettype<>'trigger'::regtype AND f.proname NOT LIKE 'internal_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.signature);
  ELSE EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated',f.signature);END IF;
 END LOOP;
END $$;

-- Equivalent OR combinations for tables whose policies share an identical role
-- set. ALL policies are expanded into explicit commands to avoid duplicate SELECT.
DO $$ DECLARE t record;p record;command_name text;role_list text;using_expr text;check_expr text; BEGIN
 FOR t IN SELECT schemaname,tablename FROM pg_policies WHERE schemaname='public' GROUP BY schemaname,tablename
 HAVING count(DISTINCT roles::text)=1 AND bool_and(permissive='PERMISSIVE') LOOP
  SELECT string_agg(quote_ident(r),',') INTO role_list FROM unnest((SELECT roles FROM pg_policies WHERE schemaname=t.schemaname AND tablename=t.tablename LIMIT 1)) r;
  -- Save definitions in a temporary relation before dropping any policy.
  CREATE TEMP TABLE IF NOT EXISTS ssi_policy_work(cmd text,qual text,with_check text) ON COMMIT DROP;
  TRUNCATE ssi_policy_work;
  INSERT INTO ssi_policy_work SELECT x.cmd,x.qual,x.with_check FROM pg_policies x WHERE x.schemaname=t.schemaname AND x.tablename=t.tablename;
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname=t.schemaname AND tablename=t.tablename LOOP EXECUTE format('DROP POLICY %I ON %I.%I',p.policyname,t.schemaname,t.tablename); END LOOP;
  FOREACH command_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
   SELECT string_agg('('||coalesce(w.qual,'true')||')',' OR '),string_agg('('||coalesce(w.with_check,w.qual,'true')||')',' OR ') INTO using_expr,check_expr FROM ssi_policy_work w WHERE w.cmd IN(command_name,'ALL');
   IF using_expr IS NOT NULL THEN
    IF command_name='INSERT' THEN EXECUTE format('CREATE POLICY %I ON %I.%I FOR INSERT TO %s WITH CHECK (%s)','ssi_insert',t.schemaname,t.tablename,role_list,check_expr);
    ELSIF command_name='UPDATE' THEN EXECUTE format('CREATE POLICY %I ON %I.%I FOR UPDATE TO %s USING (%s) WITH CHECK (%s)','ssi_update',t.schemaname,t.tablename,role_list,using_expr,check_expr);
    ELSE EXECUTE format('CREATE POLICY %I ON %I.%I FOR %s TO %s USING (%s)','ssi_'||lower(command_name),t.schemaname,t.tablename,command_name,role_list,using_expr);END IF;
   END IF;
  END LOOP;
 END LOOP;
END $$;
-- Uncorrelated identity checks become per-statement initplans. Scope predicates
-- with row-dependent arguments remain per row and retain immediate revocation.
DO $$ DECLARE p record;expr text;check_expr text;fn text; BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public' LOOP
  expr:=p.qual;check_expr:=p.with_check;
  FOREACH fn IN ARRAY ARRAY['auth.uid()','auth.role()','auth.jwt()','public.app_is_active_user()','public.app_is_admin()','public.app_current_role()','public.app_has_live_session()','app_is_active_user()','app_is_admin()','app_current_role()','app_has_live_session()'] LOOP
   -- Avoid double wrapping qualified app_ functions by processing those through
   -- the unqualified branch only when no public. qualifier is present.
   IF fn LIKE 'app_%' THEN
    expr:=regexp_replace(expr,'(?<![a-zA-Z0-9_.])'||replace(replace(fn,'(', '\('),')','\)'),'('||'SELECT '||fn||')','g');
    check_expr:=regexp_replace(check_expr,'(?<![a-zA-Z0-9_.])'||replace(replace(fn,'(', '\('),')','\)'),'('||'SELECT '||fn||')','g');
   ELSE expr:=replace(expr,fn,'(SELECT '||fn||')');check_expr:=replace(check_expr,fn,'(SELECT '||fn||')');END IF;
  END LOOP;
  IF expr IS NOT NULL THEN EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)',p.policyname,p.schemaname,p.tablename,expr);END IF;
  IF check_expr IS NOT NULL THEN EXECUTE format('ALTER POLICY %I ON %I.%I WITH CHECK (%s)',p.policyname,p.schemaname,p.tablename,check_expr);END IF;
 END LOOP;
END $$;

CREATE TABLE public.workspace_revision(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),revision bigint NOT NULL DEFAULT 1);
INSERT INTO workspace_revision(singleton) VALUES(true);
ALTER TABLE workspace_revision ENABLE ROW LEVEL SECURITY;REVOKE ALL ON workspace_revision FROM PUBLIC,anon,authenticated;GRANT ALL ON workspace_revision TO service_role;
CREATE FUNCTION public.bump_workspace_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$ BEGIN UPDATE workspace_revision SET revision=revision+1 WHERE singleton;RETURN NULL;END $$;
REVOKE ALL ON FUNCTION public.bump_workspace_revision() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN('workspace_revision','auth_rate_limits','audit_logs','notification_delivery_ledger') LOOP
  EXECUTE format('CREATE TRIGGER ssi_workspace_changed AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.bump_workspace_revision()',t.tablename);
 END LOOP;
END $$;
CREATE FUNCTION public.rpc_workspace_revision() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN IF NOT app_has_live_session() THEN RAISE EXCEPTION 'Phiên đã hết hạn'; END IF;
 RETURN (SELECT md5(revision::text||auth.uid()::text) FROM workspace_revision WHERE singleton);END $$;
REVOKE ALL ON FUNCTION public.rpc_workspace_revision() FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.rpc_workspace_revision() TO authenticated,service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'RETURN result;','RETURN result||jsonb_build_object(''syncToken'',public.rpc_workspace_revision());');EXECUTE definition;
END $$;
