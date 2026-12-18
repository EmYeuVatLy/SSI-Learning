ALTER TABLE public.file_objects DROP CONSTRAINT file_objects_entity_type_check;
ALTER TABLE public.file_objects ADD CONSTRAINT file_objects_entity_type_check CHECK(entity_type IN ('material','assignment_prompt','assignment_submission','checklist_evidence','journal_evidence','task_evidence','roadmap_evidence'));
