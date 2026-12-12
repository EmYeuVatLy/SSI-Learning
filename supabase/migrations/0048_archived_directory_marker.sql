-- Expose archive markers only to admins while keeping the public user directory narrow.
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,
  '(''users'',''SELECT * FROM public.app_directory_users() ORDER BY id''),',
  '(''users'',''SELECT * FROM public.app_directory_users() ORDER BY id''),(''archivedUsers'',''SELECT id,archived_at FROM public.profiles WHERE archived_at IS NOT NULL AND app_is_admin() ORDER BY id''),');
 EXECUTE definition;
END $$;
