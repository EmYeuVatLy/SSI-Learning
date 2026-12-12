-- Only the approved display username is exposed. Technical Auth mappings and Google IDs remain private.
CREATE FUNCTION public.app_directory_users() RETURNS TABLE(id uuid,code text,full_name text,display_email text,role text,account_status text,must_change_password boolean,department text,created_at timestamptz,username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT p.id,p.code,p.full_name,p.display_email,p.role,p.account_status,p.must_change_password,p.department,p.created_at,coalesce(a.username,p.code)
 FROM profiles p LEFT JOIN auth_login_aliases a ON a.user_id=p.id WHERE app_is_active_user() AND app_current_role()<>'manager'
 AND (p.id=auth.uid() OR app_is_admin() OR EXISTS(SELECT 1 FROM intake_memberships m WHERE m.user_id=p.id AND app_is_assigned_mentor(m.intake_id)));
$$;
REVOKE ALL ON FUNCTION public.app_directory_users() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_directory_users() TO authenticated,service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'SELECT id,code,full_name,display_email,role,account_status,must_change_password,department,created_at FROM public.profiles WHERE app_current_role()<>''''manager'''' ORDER BY id','SELECT * FROM public.app_directory_users() ORDER BY id');
 EXECUTE definition;
END $$;
