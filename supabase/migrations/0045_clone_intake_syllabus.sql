-- Copy an intake's teaching structure without copying people, submissions,
-- quiz attempts, grades, attendance or private file access.
CREATE FUNCTION public.rpc_clone_intake(p_source uuid,p_code text,p_name text,p_start date,p_end date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE src public.intakes; dst public.intakes; old_course public.courses; new_course public.courses;
 old_section public.course_sections; old_material public.learning_materials; old_assignment public.assignments;
 old_quiz public.quizzes; new_quiz public.quizzes; old_question public.quiz_questions;
 old_session public.training_sessions; new_section_id uuid; new_question_id uuid;
 section_map jsonb; shift_days integer; n integer:=0; material_files_skipped integer:=0;
BEGIN
 IF NOT app_is_active_user() OR NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị được sao chép đợt'; END IF;
 IF p_code IS NULL OR p_code !~ '^[A-Za-z0-9_-]{3,30}$' OR length(trim(coalesce(p_name,'')))<3 OR p_start IS NULL OR p_end IS NULL OR p_end<p_start THEN
  RAISE EXCEPTION 'Mã, tên hoặc khoảng ngày đợt mới không hợp lệ';
 END IF;
 SELECT * INTO src FROM intakes WHERE id=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy đợt nguồn'; END IF;
 shift_days:=p_start-src.start_date;
 INSERT INTO intakes(code,name,program_version_id,start_date,end_date,status,created_by)
 VALUES(upper(p_code),trim(p_name),src.program_version_id,p_start,p_end,'Sắp khai giảng',auth.uid()) RETURNING * INTO dst;
 FOR old_course IN SELECT * FROM courses WHERE intake_id=src.id ORDER BY created_at,id LOOP
  n:=n+1;
  IF p_start+(old_course.end_date-src.start_date)>p_end THEN RAISE EXCEPTION 'Khoảng ngày đợt mới không đủ dài để sao chép khóa %',old_course.code; END IF;
  INSERT INTO courses(code,name,intake_id,description,start_date,end_date,status,pass_score,completion_criteria,artwork_variant,created_by)
  VALUES(upper(p_code)||'-'||lpad(n::text,2,'0'),old_course.name,dst.id,old_course.description,
    old_course.start_date+shift_days,old_course.end_date+shift_days,'Nháp',old_course.pass_score,old_course.completion_criteria,old_course.artwork_variant,auth.uid()) RETURNING * INTO new_course;
  section_map:='{}'::jsonb;
  FOR old_section IN SELECT * FROM course_sections WHERE course_id=old_course.id ORDER BY sort_order,id LOOP
   INSERT INTO course_sections(course_id,group_key,title,sort_order) VALUES(new_course.id,old_section.group_key,old_section.title,old_section.sort_order) RETURNING id INTO new_section_id;
   section_map:=section_map||jsonb_build_object(old_section.id::text,new_section_id::text);
  END LOOP;
  FOR old_material IN SELECT * FROM learning_materials WHERE course_id=old_course.id ORDER BY sort_order,id LOOP
   IF old_material.file_object_id IS NOT NULL THEN material_files_skipped:=material_files_skipped+1; END IF;
   INSERT INTO learning_materials(course_id,section_id,group_key,title,material_type,content_markdown,external_url,file_object_id,duration_label,is_required_for_completion,sort_order)
   VALUES(new_course.id,CASE WHEN old_material.section_id IS NULL THEN NULL ELSE (section_map->>old_material.section_id::text)::uuid END,
    old_material.group_key,old_material.title,old_material.material_type,old_material.content_markdown,old_material.external_url,NULL,
    old_material.duration_label,old_material.is_required_for_completion,old_material.sort_order);
  END LOOP;
  FOR old_assignment IN SELECT * FROM assignments WHERE course_id=old_course.id ORDER BY created_at,id LOOP
   INSERT INTO assignments(course_id,group_key,title,description,instructions,due_at,lock_at,allow_late,max_score,pass_threshold,weight,is_hidden_score)
   VALUES(new_course.id,old_assignment.group_key,old_assignment.title,old_assignment.description,old_assignment.instructions,
    old_assignment.due_at+shift_days*interval '1 day',CASE WHEN old_assignment.lock_at IS NULL THEN NULL ELSE old_assignment.lock_at+shift_days*interval '1 day' END,
    old_assignment.allow_late,old_assignment.max_score,old_assignment.pass_threshold,old_assignment.weight,old_assignment.is_hidden_score);
  END LOOP;
  FOR old_quiz IN SELECT * FROM quizzes WHERE course_id=old_course.id ORDER BY created_at,id LOOP
   INSERT INTO quizzes(course_id,group_key,title,description,due_at,duration_minutes,max_attempts,shuffle_questions,allow_review_answers,max_score,pass_threshold,weight,is_hidden_score)
   VALUES(new_course.id,old_quiz.group_key,old_quiz.title,old_quiz.description,old_quiz.due_at+shift_days*interval '1 day',
    old_quiz.duration_minutes,old_quiz.max_attempts,old_quiz.shuffle_questions,old_quiz.allow_review_answers,old_quiz.max_score,
    old_quiz.pass_threshold,old_quiz.weight,old_quiz.is_hidden_score) RETURNING * INTO new_quiz;
   FOR old_question IN SELECT * FROM quiz_questions WHERE quiz_id=old_quiz.id ORDER BY sort_order,id LOOP
    INSERT INTO quiz_questions(quiz_id,question_type,prompt,options,points,sort_order)
    VALUES(new_quiz.id,old_question.question_type,old_question.prompt,old_question.options,old_question.points,old_question.sort_order) RETURNING id INTO new_question_id;
    INSERT INTO quiz_answer_keys(question_id,correct_indices,rubric_note)
    SELECT new_question_id,correct_indices,rubric_note FROM quiz_answer_keys WHERE question_id=old_question.id;
   END LOOP;
  END LOOP;
  FOR old_session IN SELECT * FROM training_sessions WHERE course_id=old_course.id ORDER BY session_order,id LOOP
   INSERT INTO training_sessions(course_id,intake_id,title,session_order,scheduled_start,scheduled_end,location_or_link,instructor_id)
   VALUES(new_course.id,dst.id,old_session.title,old_session.session_order,old_session.scheduled_start+shift_days*interval '1 day',
    old_session.scheduled_end+shift_days*interval '1 day',old_session.location_or_link,NULL);
  END LOOP;
 END LOOP;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
 VALUES(auth.uid(),'CLONE_INTAKE','intake',dst.id::text,jsonb_build_object('source',src.id,'courses',n,'fileMaterialsNeedReupload',material_files_skipped),'Sao chép cấu trúc đợt; không sao chép người và kết quả');
 RETURN jsonb_build_object('intakeId',dst.id,'courses',n,'fileMaterialsNeedReupload',material_files_skipped);
END $$;
REVOKE ALL ON FUNCTION public.rpc_clone_intake(uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_clone_intake(uuid,text,text,date,date) TO authenticated;
