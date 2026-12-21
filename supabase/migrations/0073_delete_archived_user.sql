-- Account deletion, old audit attribution and the new audit event commit together.
ALTER TABLE public.audit_logs ADD COLUMN deleted_actor_id uuid;

CREATE FUNCTION public.rpc_delete_archived_user(p_target uuid, p_code text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  target public.profiles%ROWTYPE;
BEGIN
  IF public.app_is_admin() IS NOT TRUE OR public.app_is_active_user() IS NOT TRUE THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
  END IF;
  IF actor = p_target THEN RETURN 'SELF'; END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN RETURN 'INVALID'; END IF;

  SELECT * INTO target FROM public.profiles WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN RETURN 'MISSING'; END IF;
  IF target.archived_at IS NULL OR target.account_status <> 'locked' THEN RETURN 'ACTIVE'; END IF;
  IF target.code IS DISTINCT FROM btrim(p_code) THEN RETURN 'CODE'; END IF;

  -- Cascades must never remove other people's replies, shared work or file metadata.
  IF EXISTS (SELECT FROM public.discussion_threads WHERE author_id = p_target)
    OR EXISTS (SELECT FROM public.discussion_posts WHERE author_id = p_target)
    OR EXISTS (SELECT FROM public.mentoring_meetings WHERE mentor_id = p_target)
    OR EXISTS (SELECT FROM public.file_objects WHERE owner_id = p_target)
    OR EXISTS (SELECT FROM storage.objects WHERE owner_id = p_target::text)
  THEN RETURN 'SHARED'; END IF;

  UPDATE public.audit_logs SET deleted_actor_id = actor_id, actor_id = NULL WHERE actor_id = p_target;
  DELETE FROM public.calendar_entries WHERE owner_id = p_target AND visibility = 'personal';
  DELETE FROM public.roadmap_submissions WHERE learner_id = p_target;
  DELETE FROM auth.users WHERE id = p_target;
  IF NOT FOUND OR EXISTS (SELECT FROM public.profiles WHERE id = p_target) THEN
    RAISE EXCEPTION 'Incomplete identity deletion';
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,reason)
    VALUES (actor,'DELETE_USER','profile',p_target::text,btrim(p_reason));
  RETURN 'DELETED';
EXCEPTION WHEN foreign_key_violation THEN
  -- The exception rolls back the entire block, including audit and personal changes.
  RETURN 'LINKED';
END $$;
REVOKE ALL ON FUNCTION public.rpc_delete_archived_user(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_delete_archived_user(uuid,text,text) TO authenticated;
