CREATE TABLE public.manager_scopes(
 intake_id uuid NOT NULL REFERENCES public.intakes(id) ON DELETE CASCADE,
 manager_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 assigned_by uuid REFERENCES public.profiles(id),is_active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(intake_id,manager_id)
);
ALTER TABLE public.manager_scopes ENABLE ROW LEVEL SECURITY;
CREATE POLICY manager_scope_read ON public.manager_scopes FOR SELECT USING(app_is_active_user() AND (app_is_admin() OR manager_id=auth.uid()));
CREATE POLICY manager_scope_write ON public.manager_scopes FOR ALL USING(app_is_admin()) WITH CHECK(app_is_admin());
GRANT ALL ON public.manager_scopes TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.manager_scopes TO authenticated;
CREATE FUNCTION public.app_can_report_intake(p_intake_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT app_is_admin() OR app_is_assigned_mentor(p_intake_id) OR (app_is_active_user() AND EXISTS(
 SELECT 1 FROM manager_scopes m JOIN profiles p ON p.id=m.manager_id WHERE m.intake_id=p_intake_id AND m.manager_id=auth.uid() AND m.is_active AND p.role='manager'));
$$;
DROP POLICY intakes_select ON public.intakes;
CREATE POLICY intakes_select ON public.intakes FOR SELECT USING(app_is_active_user() AND (app_can_report_intake(id) OR EXISTS(
 SELECT 1 FROM intake_memberships m WHERE m.intake_id=intakes.id AND m.user_id=auth.uid())));

ALTER TABLE public.kpi_snapshots ADD COLUMN superseded_at timestamptz;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text)'::regprocedure) INTO definition;
 definition:=replace(definition,$from$'Đã duyệt' THEN TRUE$from$,$to$'Đã duyệt' THEN (p_overall_percent IS NOT NULL AND p_classification IN ('Đạt','Cần cải thiện','Cần hỗ trợ'))$to$);
 definition:=replace(definition,$from$IF p_next_status = 'Đã duyệt' AND p_kpi_summary IS NOT NULL THEN$from$,$to$IF p_next_status = 'Đã duyệt' AND p_kpi_summary IS NOT NULL AND v_journal.kpi_published THEN$to$);
 definition:=replace(definition,'  v_new_rev := v_journal.revision + 1;',
 '  IF p_next_status IN (''Mở lại'',''Yêu cầu sửa'') THEN UPDATE kpi_snapshots SET published=false,superseded_at=now() WHERE journal_id=v_journal.id AND published; END IF; v_new_rev := v_journal.revision + 1;');
 -- The previous migration inserted the assignment on the same line.
 definition:=replace(definition,'END IF; v_new_rev := v_journal.revision + 1;',
 'END IF; IF p_next_status IN (''Mở lại'',''Yêu cầu sửa'') THEN UPDATE kpi_snapshots SET published=false,superseded_at=now() WHERE journal_id=v_journal.id AND published; END IF; v_new_rev := v_journal.revision + 1;');
 EXECUTE definition;
END $$;

CREATE FUNCTION public.rpc_report_summary(p_intake_id uuid DEFAULT NULL,p_from date DEFAULT NULL,p_to date DEFAULT NULL,p_as_of timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; cutoff timestamptz:=coalesce(p_as_of,now()); historic boolean:=p_as_of IS NOT NULL; BEGIN
 IF NOT app_is_active_user() OR app_current_role() NOT IN('admin','mentor','manager') THEN RAISE EXCEPTION 'Không được xem báo cáo'; END IF;
 IF cutoff>now() OR (p_from IS NOT NULL AND p_to<p_from) THEN RAISE EXCEPTION 'Khoảng ngày không hợp lệ'; END IF;
 WITH scoped AS(SELECT * FROM intakes i WHERE app_can_report_intake(i.id) AND (p_intake_id IS NULL OR i.id=p_intake_id) AND i.created_at<=cutoff),
 report_rows AS(SELECT i.id,i.code,i.name,CASE WHEN historic THEN 'Chưa tái dựng trạng thái' ELSE i.status END AS status,
  CASE WHEN historic THEN NULL ELSE (SELECT count(*) FROM intake_memberships m WHERE m.intake_id=i.id AND m.status='Đang tham gia') END AS active_count,
  CASE WHEN historic THEN NULL ELSE (SELECT count(*) FROM intake_memberships m WHERE m.intake_id=i.id) END AS total_count,
  CASE WHEN historic THEN NULL ELSE (SELECT count(*) FROM attendance_records a WHERE a.intake_id=i.id AND NOT a.archived AND a.check_in_status='Đã xác nhận' AND a.check_out_status='Đã xác nhận' AND a.conclusion='Đúng giờ' AND (p_from IS NULL OR a.work_date>=p_from) AND (p_to IS NULL OR a.work_date<=p_to)) END AS on_time,
  CASE WHEN historic THEN NULL ELSE (SELECT count(*) FROM attendance_records a WHERE a.intake_id=i.id AND NOT a.archived AND a.check_in_status='Đã xác nhận' AND a.check_out_status='Đã xác nhận' AND a.conclusion='Trễ' AND (p_from IS NULL OR a.work_date>=p_from) AND (p_to IS NULL OR a.work_date<=p_to)) END AS late,
  (SELECT round(avg(s.overall_percent),2) FROM kpi_snapshots s JOIN weekly_journals j ON j.id=s.journal_id JOIN intake_memberships m ON m.id=j.membership_id
    WHERE m.intake_id=i.id AND s.overall_percent IS NOT NULL AND s.classification IN('Đạt','Cần cải thiện','Cần hỗ trợ') AND s.frozen_at<=cutoff
    AND ((NOT historic AND s.published) OR (historic AND (s.superseded_at IS NULL OR s.superseded_at>cutoff)))) AS kpi
 FROM scoped i)
 SELECT jsonb_build_object('intakes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'code',code,'name',name,'status',status)) FROM report_rows),'[]'::jsonb),
 'summaryRows',coalesce((SELECT jsonb_agg(jsonb_build_object('intakeId',id,'intakeCode',code,'intakeName',name,'intakeStatus',status,'activeLearners',active_count,'totalLearners',total_count,'attendanceConfirmedOnTime',on_time,'attendanceConfirmedLate',late,'avgPublishedKpiPercent',kpi)) FROM report_rows),'[]'::jsonb),
 'asOf',cutoff,'historical',historic,'limitations',CASE WHEN historic THEN 'KPI dùng snapshot thực tế tại ngày chọn. Chưa tái dựng lịch sử trạng thái hồ sơ, bảng công và điểm học tập; các ô tương ứng để trống.' ELSE 'Bảng công chỉ tính ngày đã xác nhận cả vào và ra. Điểm học tập không gộp vào KPI.' END) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rpc_report_summary(uuid,date,date,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_report_summary(uuid,date,date,timestamptz) TO authenticated;
