// The two local accounts share decisions, but each inbox is private.
import { randomUUID } from 'node:crypto';
import { evaluateSingleWeekKpi } from '../shared/kpi.ts';

export function createApprovalPreview(weeklyJournals, checklistItems) {
  const journalRevisions = [], checklistHistory = [];
  const fail = (message,status=400) => ({status,body:{message,error:status===409?'CONFLICT_REVISION':'INVALID_TRANSITION'}});
  const success = body => ({status:200,changed:true,body});
  const submitted = status => ['Đã gửi','Chờ duyệt'].includes(status);
  const editable = status => ['Nháp','Mở lại','Yêu cầu sửa'].includes(status);
  const scope = (role,id) => {
    const journals = weeklyJournals.filter(j => role==='admin' || j.learner_id===id);
    return {weeklyJournals:journals,
      journalRevisions:journalRevisions.filter(r => journals.some(j => j.id===r.journal_id)),
      checklistHistory:checklistHistory.filter(r => checklistItems.some(i => i.id===r.checklist_item_id && (role==='admin'||i.learner_id===id)))};
  };
  function handle(role,actor,path,method,data) {
    if (method!=='POST') return;
    const journal = path.match(/^\/api\/practice\/journals\/([^/]+)\/transition$/);
    const check = path.match(/^\/api\/practice\/checklist\/([^/]+)\/update$/);
    if (!journal && !check) return;
    const row = journal ? weeklyJournals.find(j=>j.id===journal[1]) : checklistItems.find(i=>i.id===check[1]);
    if (!row) return fail('Không tìm thấy hồ sơ.',404);
    const now = new Date().toISOString();
    const reviewer = role==='admin' && actor!==row.learner_id;
    const owner = role==='learner' && actor===row.learner_id;
    const status = journal ? data.nextStatus : data.status;
    const note = String(journal ? data.reason??'' : data.reviewNote??'').trim();
    const writing = ['Nháp','Đã gửi'].includes(status);
    if (writing) {
      if (!owner && !(journal && reviewer)) return fail('Không được chỉnh sửa hồ sơ.',403);
      if (!editable(row.status) && !(journal && reviewer && row.status==='Đã gửi' && status==='Đã gửi'))
        return fail('Hồ sơ không thể chỉnh sửa ở trạng thái này.',409);
    } else {
      if (!reviewer) return fail('Không có quyền duyệt hồ sơ.',403);
      const valid = status==='Mở lại' ? journal && row.status==='Đã duyệt' :
        ['Đã duyệt','Yêu cầu sửa'].includes(status) && (submitted(row.status) || (check && row.status==='Đã duyệt' && status==='Yêu cầu sửa'));
      if (!valid) return fail('Hồ sơ không ở trạng thái phù hợp để duyệt.',409);
    }
    if (reviewer && note.length < (journal?3:2)) return fail('Cần nhập lý do.');
    const event = {id:randomUUID(),actor_id:actor,status,created_at:now,reason:note};
    if (journal) {
      if (data.expectedRevision!==row.revision) return fail('Nhật ký đã thay đổi. Vui lòng tải lại.',409);
      const changes = {};
      if (writing) {
        const fields = {workSummary:'work_summary',resultsSummary:'results_summary',blockersSummary:'blockers_summary',nextPlan:'next_plan',
          evidenceLinks:'evidence_links',kpiMetrics:'kpi_metrics'};
        for (const [key,field] of Object.entries(fields)) if (data[key]!=null) changes[field]=data[key];
        if (changes.evidence_links && (!Array.isArray(changes.evidence_links) || changes.evidence_links.some(url=>!/^https?:\/\//i.test(url))))
          return fail('Liên kết minh chứng không hợp lệ.');
      }
      const checks = checklistItems.filter(i=>i.learner_id===row.learner_id && i.course_id===row.course_id);
      const summary = evaluateSingleWeekKpi({input:changes.kpi_metrics??row.kpi_metrics,checklistApprovedCount:checks.filter(i=>i.status==='Đã duyệt').length,
        checklistTotalApplicable:checks.length,approvedByMentor:status==='Đã duyệt'});
      Object.assign(row,changes,{status,updated_at:now,revision:row.revision+1,kpi_summary:summary,
        kpi_published:status==='Đã duyệt' && summary.overallPercent!=null});
      journalRevisions.push({...event,journal_id:row.id,revision_number:row.revision,snapshot:{...row}});
      return success({journal:row,kpiSummary:summary});
    }
    if (writing) {
      row.evidence_text = data.evidenceText??row.evidence_text;
      if (data.evidenceFileId!==undefined) row.evidence_file_id=data.evidenceFileId;
      row.review_note='';
    } else Object.assign(row,{review_note:note,reviewed_by:actor,reviewed_at:now});
    Object.assign(row,{status,updated_at:now});
    checklistHistory.push({...event,checklist_item_id:row.id,evidence_text:row.evidence_text||''});
    return success({item:row});
  }
  return {scope,handle};
}
