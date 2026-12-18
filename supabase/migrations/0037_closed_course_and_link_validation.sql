CREATE FUNCTION public.app_can_participate_course(p_course uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_can_access_course(p_course) AND EXISTS(SELECT 1 FROM courses WHERE id=p_course AND status='Đang mở');
$$;
REVOKE ALL ON FUNCTION public.app_can_participate_course(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_can_participate_course(uuid) TO authenticated,service_role;
DO $$ DECLARE f record; definition text; BEGIN
 FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
 ('guard_business_write','app_can_upload_file','rpc_save_submission','rpc_request_makeup','rpc_create_journal','rpc_submit_quiz_attempt') LOOP
  definition:=pg_get_functiondef(f.oid);
  EXECUTE replace(definition,'app_can_access_course(','app_can_participate_course(');
 END LOOP;
 SELECT pg_get_functiondef(oid) INTO definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='rpc_transition_journal';
 definition:=replace(definition,'BEGIN','BEGIN
 IF app_current_role()=''learner'' AND EXISTS(SELECT 1 FROM weekly_journals WHERE id=p_journal_id AND NOT app_can_participate_course(course_id)) THEN RAISE EXCEPTION ''Khóa học đã đóng quyền gửi nhật ký''; END IF;');
 EXECUTE definition;
END $$;
ALTER TABLE public.learning_materials ADD CONSTRAINT material_http_url CHECK(external_url IS NULL OR external_url ~* '^https?://[^[:space:]]+$');
CREATE FUNCTION public.app_valid_evidence_links(p_links jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
 IF jsonb_typeof(p_links)<>'array' OR jsonb_array_length(p_links)>30 THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_links) x WHERE x !~* '^https?://[^[:space:]]+$' OR length(x)>2000);
END $$;
ALTER TABLE public.weekly_journals ADD CONSTRAINT journal_http_links CHECK(app_valid_evidence_links(evidence_links));
REVOKE ALL ON FUNCTION public.app_valid_evidence_links(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_valid_evidence_links(jsonb) TO authenticated,service_role;
