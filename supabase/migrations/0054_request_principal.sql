-- Resolve only the current caller in one database round trip. Every request
-- still reads current role, account status, scopes and auth session validity.
CREATE OR REPLACE FUNCTION public.rpc_request_principal() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.profiles; scope_ids jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RETURN NULL; END IF;
 -- A revoked token must not reveal profile fields, including lock status.
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.user_id=auth.uid()
   AND s.id::text=auth.jwt()->>'session_id' AND (s.not_after IS NULL OR s.not_after>now())
   AND (auth.jwt()->>'exp')::bigint>extract(epoch FROM now())) THEN
  RETURN jsonb_build_object('sessionLive',false);
 END IF;
 SELECT * INTO p FROM public.profiles WHERE id=auth.uid();
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p.account_status='locked' THEN RETURN jsonb_build_object('sessionLive',false,'accountStatus','locked'); END IF;
 IF NOT public.app_has_live_session() THEN RETURN jsonb_build_object('sessionLive',false); END IF;
 IF p.role='manager' THEN
  SELECT coalesce(jsonb_agg(intake_id),'[]') INTO scope_ids FROM public.manager_scopes WHERE manager_id=p.id AND is_active;
 ELSIF p.role IN ('mentor','admin') THEN
  SELECT coalesce(jsonb_agg(intake_id),'[]') INTO scope_ids FROM public.intake_mentors WHERE mentor_id=p.id AND is_active;
 ELSE scope_ids:='[]'; END IF;
 RETURN jsonb_build_object('id',p.id,'code',p.code,'username',coalesce((SELECT username FROM public.auth_login_aliases WHERE user_id=p.id),p.code),
  'fullName',p.full_name,'displayEmail',p.display_email,'role',p.role,'accountStatus',p.account_status,
  'mustChangePassword',p.must_change_password,'department',p.department,'assignedIntakeIds',scope_ids,'sessionLive',true);
END $$;
REVOKE ALL ON FUNCTION public.rpc_request_principal() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_request_principal() TO authenticated,service_role;
