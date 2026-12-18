DROP POLICY file_objects_select ON public.file_objects;
CREATE POLICY file_objects_select ON public.file_objects FOR SELECT USING(
 public.app_is_active_user() AND (owner_id=auth.uid() OR public.app_can_read_file(id)));
