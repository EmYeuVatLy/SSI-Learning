ALTER TABLE public.quizzes ADD COLUMN description text NOT NULL DEFAULT '';
ALTER TABLE public.quiz_attempts ADD COLUMN graded_at timestamptz;
ALTER TABLE public.quiz_attempts DROP CONSTRAINT quiz_attempts_status_check;
ALTER TABLE public.quiz_attempts ADD CONSTRAINT quiz_attempts_status_check CHECK(status IN('Đang làm','Đã nộp','Hết giờ tự chốt','Đã chấm'));
CREATE POLICY questions_staff_write ON public.quiz_questions FOR ALL USING(EXISTS(SELECT 1 FROM quizzes q WHERE q.id=quiz_id AND app_can_review_course(q.course_id))) WITH CHECK(EXISTS(SELECT 1 FROM quizzes q WHERE q.id=quiz_id AND app_can_review_course(q.course_id)));

CREATE FUNCTION public.rpc_create_quiz(p_course_id uuid,p_input jsonb) RETURNS public.quizzes LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.quizzes; item jsonb; question_id uuid; ordinal integer:=0; option_count integer; kind text; BEGIN
 IF NOT app_can_review_course(p_course_id) THEN RAISE EXCEPTION 'Không phụ trách khóa học'; END IF;
 IF jsonb_array_length(p_input->'questions') NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Cần từ 1 đến 200 câu hỏi'; END IF;
 INSERT INTO quizzes(course_id,title,description,due_at,duration_minutes,max_attempts,max_score,pass_threshold,weight,is_hidden_score,allow_review_answers,shuffle_questions)
 VALUES(p_course_id,p_input->>'title',coalesce(p_input->>'description',''),(p_input->>'dueAt')::timestamptz,(p_input->>'durationMinutes')::integer,(p_input->>'maxAttempts')::integer,(p_input->>'maxScore')::numeric,(p_input->>'passThreshold')::numeric,(p_input->>'weight')::numeric,(p_input->>'isHiddenScore')::boolean,(p_input->>'allowReviewAnswers')::boolean,coalesce((p_input->>'shuffleQuestions')::boolean,false)) RETURNING * INTO q;
 FOR item IN SELECT value FROM jsonb_array_elements(p_input->'questions') LOOP
   kind:=item->>'questionType';option_count:=jsonb_array_length(item->'options');
   IF kind<>'essay' THEN
     IF option_count<2 OR jsonb_array_length(item->'correctIndices')<1 THEN RAISE EXCEPTION 'Câu trắc nghiệm cần lựa chọn và đáp án'; END IF;
     IF kind IN('single_choice','true_false') AND jsonb_array_length(item->'correctIndices')<>1 THEN RAISE EXCEPTION 'Câu một lựa chọn cần đúng một đáp án'; END IF;
     IF kind='true_false' AND option_count<>2 THEN RAISE EXCEPTION 'Đúng/sai cần hai lựa chọn'; END IF;
     IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(item->'correctIndices') x WHERE x::integer<0 OR x::integer>=option_count) THEN RAISE EXCEPTION 'Đáp án ngoài phạm vi lựa chọn'; END IF;
   END IF;
   ordinal:=ordinal+1;
   INSERT INTO quiz_questions(quiz_id,question_type,prompt,options,points,sort_order) VALUES(q.id,kind,item->>'prompt',item->'options',(item->>'points')::numeric,ordinal) RETURNING id INTO question_id;
   INSERT INTO quiz_answer_keys(question_id,correct_indices,rubric_note) VALUES(question_id,item->'correctIndices',coalesce(item->>'rubricNote',''));
 END LOOP;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,after_data,reason) VALUES(auth.uid(),'CREATE_QUIZ','quiz',q.id::text,jsonb_build_object('question_count',ordinal),'Tạo bài kiểm tra nguyên khối');
 RETURN q;
END $$;

ALTER FUNCTION public.rpc_submit_quiz_attempt(uuid,boolean) RENAME TO internal_submit_quiz_attempt;
REVOKE ALL ON FUNCTION public.internal_submit_quiz_attempt(uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.rpc_submit_quiz_attempt(p_attempt_id uuid,p_auto_expired boolean DEFAULT false) RETURNS public.quiz_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.quiz_attempts; q public.quizzes; BEGIN
 IF NOT (app_is_active_user() OR auth.role()='service_role') THEN RAISE EXCEPTION 'Không có phiên hợp lệ'; END IF;
 SELECT * INTO a FROM quiz_attempts WHERE id=p_attempt_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lượt'; END IF;
 SELECT * INTO q FROM quizzes WHERE id=a.quiz_id;
 IF auth.role()<>'service_role' AND (a.learner_id<>auth.uid() OR NOT app_can_access_course(q.course_id)) THEN RAISE EXCEPTION 'Không sở hữu lượt hoặc đã thu hồi quyền'; END IF;
 IF p_auto_expired AND now()<a.expires_at THEN RAISE EXCEPTION 'Lượt chưa hết giờ'; END IF;
 -- Unanswered essay is explicitly zero; a written essay remains ungraded.
 INSERT INTO quiz_answers(attempt_id,question_id,awarded_points,grader_feedback)
 SELECT a.id,x.id,0,'Không có câu trả lời' FROM quiz_questions x WHERE x.quiz_id=q.id AND x.question_type='essay' AND NOT EXISTS(SELECT 1 FROM quiz_answers z WHERE z.attempt_id=a.id AND z.question_id=x.id);
 a:=internal_submit_quiz_attempt(p_attempt_id,p_auto_expired);
 IF auth.role()<>'service_role' AND q.is_hidden_score THEN a.total_score:=NULL;a.objective_score:=NULL;a.essay_score:=NULL;a.feedback:=''; END IF;
 RETURN a;
END $$;

CREATE FUNCTION public.rpc_grade_quiz_essays(p_attempt_id uuid,p_grades jsonb,p_feedback text) RETURNS public.quiz_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.quiz_attempts; q public.quizzes; g jsonb; answer public.quiz_answers; question public.quiz_questions; earned numeric; total numeric; pending integer; before_row jsonb; BEGIN
 SELECT * INTO a FROM quiz_attempts WHERE id=p_attempt_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lượt'; END IF;
 SELECT * INTO q FROM quizzes WHERE id=a.quiz_id;
 IF NOT app_can_review_course(q.course_id) OR a.learner_id=auth.uid() THEN RAISE EXCEPTION 'Không được chấm lượt này'; END IF;
 IF a.status='Đang làm' THEN RAISE EXCEPTION 'Chưa kết thúc bài kiểm tra'; END IF;
 IF jsonb_array_length(p_grades)<1 THEN RAISE EXCEPTION 'Cần nội dung chấm'; END IF;
 before_row:=to_jsonb(a);
 FOR g IN SELECT value FROM jsonb_array_elements(p_grades) LOOP
   SELECT * INTO answer FROM quiz_answers WHERE id=(g->>'answerId')::uuid AND attempt_id=a.id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Câu trả lời không thuộc lượt'; END IF;
   SELECT * INTO question FROM quiz_questions WHERE id=answer.question_id;
   IF question.question_type<>'essay' OR (g->>'awardedPoints')::numeric NOT BETWEEN 0 AND question.points THEN RAISE EXCEPTION 'Chỉ chấm tự luận trong thang điểm'; END IF;
   UPDATE quiz_answers SET awarded_points=(g->>'awardedPoints')::numeric,grader_feedback=coalesce(g->>'feedback',''),updated_at=now() WHERE id=answer.id;
 END LOOP;
 SELECT sum(coalesce(x.awarded_points,0)),count(*) FILTER(WHERE y.question_type='essay' AND x.awarded_points IS NULL) INTO earned,pending FROM quiz_questions y LEFT JOIN quiz_answers x ON x.question_id=y.id AND x.attempt_id=a.id WHERE y.quiz_id=q.id;
 SELECT sum(points) INTO total FROM quiz_questions WHERE quiz_id=q.id;
 UPDATE quiz_attempts SET total_score=CASE WHEN pending=0 THEN round(earned/total*q.max_score,2) END,feedback=p_feedback,graded_by=auth.uid(),graded_at=now(),status=CASE WHEN pending=0 THEN 'Đã chấm' ELSE status END,revision=revision+1 WHERE id=a.id RETURNING * INTO a;
 INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,before_data,after_data,reason) VALUES(auth.uid(),'GRADE_ESSAY','quiz_attempt',a.id::text,before_row,to_jsonb(a),p_feedback);
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.rpc_create_quiz(uuid,jsonb),public.rpc_submit_quiz_attempt(uuid,boolean),public.rpc_grade_quiz_essays(uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_quiz(uuid,jsonb),public.rpc_submit_quiz_attempt(uuid,boolean),public.rpc_grade_quiz_essays(uuid,jsonb,text) TO authenticated,service_role;
