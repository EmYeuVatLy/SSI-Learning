CREATE OR REPLACE FUNCTION public.app_is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM profiles p JOIN auth.sessions s ON s.user_id=p.id
 WHERE p.id=auth.uid() AND p.account_status='active' AND s.id::text=auth.jwt()->>'session_id'
 AND (s.not_after IS NULL OR s.not_after>now()) AND (auth.jwt()->>'exp')::bigint>extract(epoch FROM now()));
$$;
CREATE OR REPLACE FUNCTION public.app_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='admin');
$$;
CREATE OR REPLACE FUNCTION public.app_is_assigned_mentor(target_intake_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_active_user() AND EXISTS(SELECT 1 FROM profiles p JOIN intake_mentors m ON m.mentor_id=p.id WHERE p.id=auth.uid() AND p.role='mentor' AND m.intake_id=target_intake_id AND m.is_active);
$$;
CREATE FUNCTION public.rpc_consume_login_attempt(p_key text,p_limit integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.auth_rate_limits; BEGIN
 IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Server only'; END IF;
 IF p_limit NOT BETWEEN 1 AND 1000 OR length(p_key)>200 THEN RAISE EXCEPTION 'Invalid limiter'; END IF;
 INSERT INTO auth_rate_limits(rate_key,attempt_count,window_start) VALUES(p_key,1,now()) ON CONFLICT(rate_key) DO UPDATE SET
 attempt_count=CASE WHEN auth_rate_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE auth_rate_limits.attempt_count+1 END,
 window_start=CASE WHEN auth_rate_limits.window_start<now()-interval '15 minutes' THEN now() ELSE auth_rate_limits.window_start END
 RETURNING * INTO r;
 RETURN r.attempt_count<=p_limit;
END $$;
CREATE FUNCTION public.rpc_revoke_user_sessions(p_user_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Server only'; END IF;
 DELETE FROM auth.sessions WHERE user_id=p_user_id;
END $$;
REVOKE ALL ON FUNCTION public.rpc_consume_login_attempt(text,integer),public.rpc_revoke_user_sessions(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_consume_login_attempt(text,integer),public.rpc_revoke_user_sessions(uuid) TO service_role;
