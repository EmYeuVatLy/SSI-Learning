CREATE FUNCTION public.app_has_live_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM profiles p JOIN auth.sessions s ON s.user_id=p.id
 WHERE p.id=auth.uid() AND p.account_status='active' AND s.id::text=auth.jwt()->>'session_id'
 AND (s.not_after IS NULL OR s.not_after>now()) AND (auth.jwt()->>'exp')::bigint>extract(epoch FROM now()));
$$;
CREATE OR REPLACE FUNCTION public.app_is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_has_live_session() AND EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND NOT must_change_password);
$$;
REVOKE ALL ON FUNCTION public.app_has_live_session() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_has_live_session() TO authenticated,service_role;
