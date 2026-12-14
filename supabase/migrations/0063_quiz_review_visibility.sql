-- NULL retains legacy marking feedback but never grants access to the key.
ALTER TABLE public.quizzes ADD COLUMN review_attempts integer[];
ALTER TABLE public.quizzes ADD CONSTRAINT valid_review_attempts CHECK
 (review_attempts IS NULL OR (cardinality(review_attempts)<=10 AND
 array_position(review_attempts,NULL) IS NULL AND 1<=ALL(review_attempts) AND max_attempts>=ALL(review_attempts)));

CREATE FUNCTION public.rpc_my_quiz_reviews()
RETURNS TABLE(attempt_id uuid, question_id uuid, solution jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT a.id,k.question_id,k.correct_indices
 FROM public.quiz_attempts a JOIN public.quizzes q ON q.id=a.quiz_id
 JOIN public.quiz_questions t ON t.quiz_id=q.id AND t.question_type<>'essay'
 JOIN public.quiz_answer_keys k ON k.question_id=t.id
 WHERE public.app_has_live_session() AND public.app_is_active_user()
   AND public.app_current_role()='learner' AND a.learner_id=auth.uid()
   AND public.app_can_access_course(q.course_id)
   AND a.status<>'Đang làm' AND a.submitted_at IS NOT NULL AND a.total_score IS NOT NULL
   AND NOT q.is_hidden_score AND q.allow_review_answers AND a.attempt_number=ANY(q.review_attempts)
   AND NOT EXISTS (SELECT 1 FROM public.quiz_attempts live WHERE live.quiz_id=q.id
      AND live.learner_id=a.learner_id AND live.status='Đang làm')
$$;
REVOKE ALL ON FUNCTION public.rpc_my_quiz_reviews() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_my_quiz_reviews() TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_create_quiz(p_course_id uuid, p_input jsonb)
 RETURNS quizzes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE q public.quizzes; item jsonb; question_id uuid; ordinal integer:=0; option_count integer; kind text; BEGIN
 IF NOT app_can_review_course(p_course_id) THEN RAISE EXCEPTION 'Không phụ trách khóa học'; END IF;
 IF jsonb_array_length(p_input->'questions') NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Cần từ 1 đến 200 câu hỏi'; END IF;
 INSERT INTO quizzes(course_id,title,description,due_at,opens_at,duration_minutes,max_attempts,max_score,pass_threshold,weight,is_hidden_score,allow_review_answers,shuffle_questions,review_attempts)
 VALUES(p_course_id,p_input->>'title',coalesce(p_input->>'description',''),(p_input->>'dueAt')::timestamptz,nullif(p_input->>'opensAt','')::timestamptz,(p_input->>'durationMinutes')::integer,(p_input->>'maxAttempts')::integer,(p_input->>'maxScore')::numeric,(p_input->>'passThreshold')::numeric,(p_input->>'weight')::numeric,(p_input->>'isHiddenScore')::boolean,(p_input->>'allowReviewAnswers')::boolean,coalesce((p_input->>'shuffleQuestions')::boolean,false),
   CASE WHEN p_input ? 'reviewAttempts' THEN ARRAY(SELECT value::int FROM jsonb_array_elements_text(p_input->'reviewAttempts')) END) RETURNING * INTO q;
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
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_read_quiz_answers()
 RETURNS SETOF quiz_answers
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.quiz_answers; q public.quizzes; a public.quiz_attempts; BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT x.* FROM quiz_answers x JOIN quiz_attempts t ON t.id=x.attempt_id JOIN quizzes z ON z.id=t.quiz_id WHERE t.learner_id=auth.uid() OR ((SELECT app_current_role()) IN ('admin','mentor') AND app_can_review_course(z.course_id)) LOOP
   SELECT * INTO a FROM quiz_attempts WHERE id=r.attempt_id;
   SELECT * INTO q FROM quizzes WHERE id=a.quiz_id;
   IF NOT app_can_review_course(q.course_id) AND (q.is_hidden_score OR NOT q.allow_review_answers OR a.status='Đang làm' OR a.total_score IS NULL
       OR (q.review_attempts IS NOT NULL AND NOT (a.attempt_number=ANY(q.review_attempts)))) THEN r.awarded_points:=NULL;r.grader_feedback:=''; END IF;
   RETURN NEXT r;
 END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_read_quiz_attempts()
 RETURNS SETOF quiz_attempts
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.quiz_attempts; q public.quizzes; BEGIN
 IF NOT app_is_active_user() THEN RETURN; END IF;
 FOR r IN SELECT a.* FROM quiz_attempts a JOIN quizzes x ON x.id=a.quiz_id WHERE a.learner_id=auth.uid() OR ((SELECT app_current_role()) IN ('admin','mentor') AND app_can_review_course(x.course_id)) LOOP
   SELECT * INTO q FROM quizzes WHERE id=r.quiz_id;
   IF NOT app_can_review_course(q.course_id) AND (q.is_hidden_score OR r.total_score IS NULL) THEN r.total_score:=NULL;r.objective_score:=NULL;r.essay_score:=NULL;r.feedback:=''; END IF;
   RETURN NEXT r;
 END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.rpc_submit_quiz_attempt(p_attempt_id uuid, p_auto_expired boolean DEFAULT false)
 RETURNS quiz_attempts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE a public.quiz_attempts; q public.quizzes; BEGIN
 IF NOT (app_is_active_user() OR auth.role()='service_role') THEN RAISE EXCEPTION 'Không có phiên hợp lệ'; END IF;
 SELECT * INTO a FROM quiz_attempts WHERE id=p_attempt_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lượt'; END IF;
 SELECT * INTO q FROM quizzes WHERE id=a.quiz_id;
 IF auth.role()<>'service_role' AND (a.learner_id<>auth.uid() OR NOT app_can_participate_course(q.course_id)) THEN RAISE EXCEPTION 'Không sở hữu lượt hoặc đã thu hồi quyền'; END IF;
 IF p_auto_expired AND now()<a.expires_at THEN RAISE EXCEPTION 'Lượt chưa hết giờ'; END IF;
 -- Every essay requires review, including a blank response.
 INSERT INTO quiz_answers(attempt_id,question_id,awarded_points,grader_feedback)
 SELECT a.id,x.id,NULL,'Không có câu trả lời' FROM quiz_questions x WHERE x.quiz_id=q.id AND x.question_type='essay' AND NOT EXISTS(SELECT 1 FROM quiz_answers z WHERE z.attempt_id=a.id AND z.question_id=x.id);
 a:=internal_submit_quiz_attempt(p_attempt_id,p_auto_expired);
 IF auth.role()<>'service_role' AND (q.is_hidden_score OR a.total_score IS NULL) THEN a.total_score:=NULL;a.objective_score:=NULL;a.essay_score:=NULL;a.feedback:=''; END IF;
 RETURN a;
END $function$;

-- Preserve invoker checks, filters, and the original RPC signatures.
DO $$
DECLARE src text;
BEGIN
 src := pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure);
 IF strpos(src, '(''answers'',')=0 THEN RAISE EXCEPTION 'Unexpected workspace definition'; END IF;
 EXECUTE replace(src, '(''answers'',', '(''quizReviews'',''SELECT * FROM public.rpc_my_quiz_reviews() ORDER BY attempt_id,question_id''), (''answers'',');
 src := pg_get_functiondef('public.rpc_clone_intake(uuid,text,text,date,date)'::regprocedure);
 IF strpos(src,'allow_review_answers,max_score')=0 OR strpos(src,'old_quiz.allow_review_answers,old_quiz.max_score')=0
 THEN RAISE EXCEPTION 'Unexpected clone definition'; END IF;
 EXECUTE replace(replace(src,'allow_review_answers,max_score','allow_review_answers,review_attempts,max_score'),
 'old_quiz.allow_review_answers,old_quiz.max_score','old_quiz.allow_review_answers,old_quiz.review_attempts,old_quiz.max_score');
END $$;
