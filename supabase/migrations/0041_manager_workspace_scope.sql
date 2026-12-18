-- Managers use scoped aggregate RPCs. Do not scan raw learner tables only to
-- return empty data; that wastes time and can hit the query timeout under load.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'EXECUTE ''SELECT coalesce(jsonb_agg(t)',
 $patch$IF app_current_role()='manager' AND source.name NOT IN ('intakes','programs','programVersions','notifications','systemSettings') THEN
     result:=result||jsonb_build_object(source.name,'[]'::jsonb);
     CONTINUE;
   END IF;
   EXECUTE 'SELECT coalesce(jsonb_agg(t)$patch$);
 EXECUTE definition;
 IF definition NOT LIKE '%source.name NOT IN%' THEN RAISE EXCEPTION 'Không áp dụng được giới hạn workspace quản lý'; END IF;
END $$;
