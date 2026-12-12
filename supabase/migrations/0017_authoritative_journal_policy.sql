-- Canonical periods and KPI decisions are enforced in PostgreSQL. RPC callers
-- cannot publish a supplied overall score, invent another week key or deadline.
CREATE FUNCTION public.rpc_create_journal(p_course_id uuid,p_period text,p_label text) RETURNS public.weekly_journals LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.intake_memberships; j public.weekly_journals; cfg jsonb; deadline jsonb; phase jsonb; monday date; due_date date; clock_time text; weekday text; day_index integer; week_index integer;
BEGIN
 IF NOT app_can_access_course(p_course_id) THEN RAISE EXCEPTION 'Không có quyền học'; END IF;
 IF p_period!~'^(20[0-9]{2}|21[0-9]{2})-W(0[1-9]|[1-4][0-9]|5[0-3])$' OR p_period IS NULL THEN RAISE EXCEPTION 'Mã tuần cần YYYY-Www'; END IF;
 monday:=to_date(p_period||'-1','IYYY-"W"IW-ID');
 IF to_char(monday,'IYYY-"W"IW')<>p_period THEN RAISE EXCEPTION 'Tuần ISO không tồn tại'; END IF;
 SELECT x.* INTO m FROM intake_memberships x JOIN courses c ON c.intake_id=x.intake_id WHERE c.id=p_course_id AND x.user_id=auth.uid() AND x.status='Đang tham gia';
 IF NOT FOUND OR monday+6<m.roadmap_start_date OR monday>(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN RAISE EXCEPTION 'Tuần nằm ngoài lộ trình đang tham gia'; END IF;
 SELECT config INTO cfg FROM program_versions WHERE id=m.program_version_id;
 SELECT value INTO deadline FROM system_settings WHERE key='journal_deadline';
 weekday:=coalesce(deadline->>'dayOfWeek',cfg#>>'{kpi,journalDeadlineDay}','Chủ nhật');
 day_index:=array_position(ARRAY['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'],weekday);
 IF day_index IS NULL THEN RAISE EXCEPTION 'Cấu hình thứ của hạn nộp không hợp lệ'; END IF;
 due_date:=monday+CASE WHEN day_index=7 THEN 6 ELSE 6+day_index END;
 clock_time:=CASE WHEN deadline IS NULL THEN coalesce(cfg#>>'{kpi,journalDeadlineTime}','20:00') ELSE lpad((deadline->>'hour'),2,'0')||':'||lpad((deadline->>'minute'),2,'0') END;
 IF clock_time!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Hạn nộp không hợp lệ'; END IF;
 week_index:=((monday-date_trunc('week',m.roadmap_start_date::timestamp)::date)/7)+1;
 SELECT value INTO phase FROM jsonb_array_elements(cfg#>'{templates,roadmapPhases}') WHERE week_index BETWEEN (value->>'weekFrom')::integer AND (value->>'weekTo')::integer LIMIT 1;
 IF phase IS NULL THEN RAISE EXCEPTION 'Chưa có cấu hình giai đoạn cho tuần này'; END IF;
 INSERT INTO weekly_journals(membership_id,course_id,learner_id,period_code,period_label,roadmap_phase,due_at)
 VALUES(m.id,p_course_id,auth.uid(),p_period,left(coalesce(p_label,p_period),120),phase->>'title',(due_date+clock_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') ON CONFLICT(membership_id,period_code) DO NOTHING RETURNING * INTO j;
 IF NOT FOUND THEN SELECT * INTO j FROM weekly_journals WHERE membership_id=m.id AND period_code=p_period; END IF;
 RETURN j;
END $$;
REVOKE INSERT ON public.weekly_journals FROM authenticated;
REVOKE ALL ON FUNCTION public.rpc_create_journal(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_journal(uuid,text,text) TO authenticated;

CREATE FUNCTION public.app_evaluate_journal(p_id uuid,p_metrics jsonb,p_approved boolean) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.weekly_journals; m public.intake_memberships; cfg jsonb; phase jsonb; monday date; week_index integer; stage_start integer; stage_end integer;
 d record; entry jsonb; prior jsonb; metrics jsonb:='[]'; missing jsonb:='[]'; applied numeric; raw numeric; raw_percent numeric; capped numeric; score_sum numeric:=0; count_valid integer:=0; score numeric; classification text; status text; note text; w integer; expected_period text; subtotal numeric; value numeric; total_checks integer; approved_checks integer;
BEGIN
 SELECT * INTO j FROM weekly_journals WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không có nhật ký'; END IF;
 SELECT * INTO m FROM intake_memberships WHERE id=j.membership_id;
 SELECT config INTO cfg FROM program_versions WHERE id=m.program_version_id;
 monday:=to_date(j.period_code||'-1','IYYY-"W"IW-ID');week_index:=((monday-date_trunc('week',m.roadmap_start_date::timestamp)::date)/7)+1;
 SELECT x INTO phase FROM jsonb_array_elements(cfg#>'{templates,roadmapPhases}') x WHERE week_index BETWEEN (x->>'weekFrom')::integer AND (x->>'weekTo')::integer LIMIT 1;
 IF phase IS NULL THEN RAISE EXCEPTION 'Chưa cấu hình giai đoạn'; END IF;
 stage_start:=(phase->>'weekFrom')::integer;stage_end:=(phase->>'weekTo')::integer;
 FOR d IN SELECT * FROM jsonb_to_recordset($definitions$[
 {"key":"video","label":"Video","unit":"video","rule":"flow"},{"key":"livestream","label":"Buổi livestream","unit":"buổi","rule":"flow"},
 {"key":"avg_duration","label":"Thời lượng trung bình","unit":"phút/buổi","rule":"weighted_avg"},{"key":"views","label":"Lượt xem livestream","unit":"lượt","rule":"flow"},
 {"key":"end_follower","label":"Follower cuối kỳ","unit":"người","rule":"stock"},{"key":"avg_concurrent_viewers","label":"Người xem đồng thời TB","unit":"người","rule":"weighted_avg"},
 {"key":"end_community_members","label":"Thành viên cộng đồng cuối kỳ","unit":"người","rule":"stock"},{"key":"new_vips","label":"VIP mới","unit":"người","rule":"flow"},
 {"key":"new_accounts","label":"Tài khoản mới","unit":"tài khoản","rule":"flow"},{"key":"activity_ratio","label":"Tỷ lệ hoạt động","unit":"%","rule":"ratio"},
 {"key":"channel_checklist","label":"Checklist xây kênh","unit":"%","rule":"checklist_ratio"}]$definitions$::jsonb) AS x(key text,label text,unit text,rule text)
 LOOP
   applied:=(phase->'targets'->>d.key)::numeric;raw:=NULL;raw_percent:=NULL;capped:=NULL;note:=NULL;entry:=p_metrics->d.key;status:='Hợp lệ';
   IF applied IS NULL THEN status:='Không áp dụng';note:='Ngoài chỉ tiêu của giai đoạn này';
   ELSIF d.rule='checklist_ratio' THEN
     SELECT count(*),count(*) FILTER(WHERE c.status='Đã duyệt') INTO total_checks,approved_checks FROM checklist_items c WHERE c.membership_id=m.id AND c.item_order<=6;
     IF total_checks>0 THEN raw:=round(approved_checks::numeric/total_checks*100,2);END IF;
   ELSIF d.key IN('new_vips','new_accounts') THEN
     subtotal:=0;
     FOR w IN stage_start..week_index LOOP
       IF w=week_index THEN prior:=p_metrics;ELSE
         expected_period:=to_char(date_trunc('week',m.roadmap_start_date::timestamp)::date+(w-1)*7,'IYYY-"W"IW');
         SELECT x.kpi_metrics INTO prior FROM weekly_journals x WHERE x.membership_id=m.id AND x.period_code=expected_period AND x.status='Đã duyệt';
       END IF;
       IF coalesce((prior->d.key->>'notApplicable')::boolean,false) OR jsonb_typeof(prior->d.key->'value') IS DISTINCT FROM 'number' THEN subtotal:=NULL;EXIT;END IF;
       value:=(prior->d.key->>'value')::numeric;IF value<0 OR value<>trunc(value) THEN subtotal:=NULL;EXIT;END IF;subtotal:=subtotal+value;
     END LOOP;
     raw:=subtotal;applied:=applied*(week_index-stage_start+1)/(stage_end-stage_start+1);
   ELSIF NOT coalesce((entry->>'notApplicable')::boolean,false) THEN
     IF d.rule='weighted_avg' THEN
       IF jsonb_typeof(entry->'numerator')='number' AND jsonb_typeof(entry->'denominator')='number' AND (entry->>'denominator')::numeric>0 THEN raw:=(entry->>'numerator')::numeric/(entry->>'denominator')::numeric;
       ELSIF jsonb_typeof(entry->'value')='number' AND jsonb_typeof(entry->'weightCount')='number' AND (entry->>'weightCount')::numeric>0 THEN raw:=(entry->>'value')::numeric;END IF;
     ELSIF d.rule='ratio' THEN
       IF jsonb_typeof(entry->'numerator')='number' AND jsonb_typeof(entry->'denominator')='number' AND (entry->>'denominator')::numeric>0 AND (entry->>'numerator')::numeric<=(entry->>'denominator')::numeric THEN raw:=round((entry->>'numerator')::numeric/(entry->>'denominator')::numeric*100,2);END IF;
     ELSIF jsonb_typeof(entry->'value')='number' THEN raw:=(entry->>'value')::numeric;IF raw<>trunc(raw) THEN raw:=NULL;END IF;
     END IF;
   END IF;
   IF applied IS NOT NULL THEN
     IF applied<=0 THEN RAISE EXCEPTION 'Mục tiêu không hợp lệ'; END IF;
     IF raw IS NULL OR raw<0 OR raw>1e12 THEN status:='Thiếu dữ liệu';raw:=NULL;missing:=missing||jsonb_build_array(d.key);
     ELSE raw_percent:=round(raw/applied*100,2);capped:=least(100,greatest(0,raw_percent));score_sum:=score_sum+capped;count_valid:=count_valid+1;END IF;
   END IF;
   metrics:=metrics||jsonb_build_array(jsonb_build_object('key',d.key,'label',d.label,'unit',d.unit,'rule',d.rule,'target',applied,'rawValue',raw,'rawRangeText',entry->>'rangeText','rawPercent',raw_percent,'cappedPercent',capped,'status',status,'note',note));
 END LOOP;
 IF jsonb_array_length(missing)=0 AND count_valid>0 THEN score:=round(score_sum/count_valid,2);END IF;
 classification:=CASE WHEN score IS NULL THEN 'Thiếu dữ liệu' WHEN NOT p_approved THEN 'Chờ duyệt' WHEN score>=coalesce((cfg#>>'{kpi,passPercent}')::numeric,90) THEN 'Đạt' WHEN score>=coalesce((cfg#>>'{kpi,improvePercent}')::numeric,70) THEN 'Cần cải thiện' ELSE 'Cần hỗ trợ' END;
 RETURN jsonb_build_object('overallPercent',score,'classification',classification,'missingKeys',missing,'metrics',metrics,'phase',phase,'roadmapWeek',week_index,'scoringRule','Trung bình bằng nhau của các tỷ lệ mục tiêu áp dụng, giới hạn 100%; giữ số liệu gốc và snapshot phiên bản.');
END $$;
REVOKE ALL ON FUNCTION public.app_evaluate_journal(uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text)'::regprocedure) INTO definition;
 definition:=replace(definition,'  v_new_rev INTEGER;','  v_new_rev INTEGER; v_computed jsonb; v_lock_membership uuid;');
 definition:=replace(definition,'  SELECT * INTO v_journal FROM public.weekly_journals',
 '  SELECT membership_id INTO v_lock_membership FROM weekly_journals WHERE id=p_journal_id; PERFORM pg_advisory_xact_lock(hashtextextended(''journal:''||v_lock_membership::text,0)); SELECT * INTO v_journal FROM public.weekly_journals');
 definition:=replace(definition,'v_new_rev := v_journal.revision + 1;',
 'v_computed:=app_evaluate_journal(v_journal.id,coalesce(p_kpi_metrics,v_journal.kpi_metrics),p_next_status=''Đã duyệt''); p_kpi_summary:=v_computed;p_overall_percent:=(v_computed->>''overallPercent'')::numeric;p_classification:=v_computed->>''classification''; v_new_rev := v_journal.revision + 1;');
 EXECUTE definition;
END $$;
