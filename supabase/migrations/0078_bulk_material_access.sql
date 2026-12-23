-- One transaction. Check ownership, course scope and expected access for each
-- file using the single-file RPC, including its audit and legacy DOC rules.
CREATE FUNCTION public.rpc_set_material_access_bulk(p_files jsonb, p_access text)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE item record; changed integer := 0;
BEGIN
  IF jsonb_typeof(p_files) IS DISTINCT FROM 'array' OR jsonb_array_length(p_files)=0 THEN
    RAISE EXCEPTION 'Hãy chọn ít nhất một tệp.';
  END IF;
  FOR item IN SELECT id,expected FROM jsonb_to_recordset(p_files) AS f(id uuid,expected text)
              ORDER BY id LOOP
    PERFORM public.rpc_set_material_access(item.id,p_access,item.expected);
    IF item.expected<>p_access THEN changed := changed+1; END IF;
  END LOOP;
  RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.rpc_set_material_access_bulk(jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_set_material_access_bulk(jsonb,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
