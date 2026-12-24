import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupplementalWorkflowsPreview } from '../scripts/v4-supplemental-workflows-fixture.mjs';

test('Local course preserves learning progress, roadmap evidence and review across roles', () => {
  const preview = createSupplementalWorkflowsPreview({
    courses:[{id:'c', status:'Đang mở', roadmap:[]}],
    enrollments:[{course_id:'c', user_id:'u', status:'active'}],
    profiles:[{id:'u', role:'learner', account_status:'active'}],
    materials:[{id:'m', course_id:'c'}], materialProgress:[], memberships:[], checklistItems:[],
  });
  const learner = (path, data = {}) => preview.handle('learner', 'u', path, 'POST', data);
  const toggle = () => learner('/api/materials/m/toggle').body.completed;
  assert.equal(toggle(), true);
  assert.equal(toggle(), false);
  const phase = {id:'p',title:'Hội nhập',weekLabel:'Tuần 1',targetOutcome:'',status:'Đang thực hiện'};
  const save = (id) => preview.handle('admin','a','/api/courses/c/roadmap','PUT',{phases:[{...phase,id}]});
  assert.equal(save('p').status,200);
  const submit = () => learner('/api/courses/c/roadmap-submissions',{phaseId:'p',content:'Bài thực hành',attachments:[]});
  const submission = submit().body.submission;
  const review = (status) => preview.handle('admin','a','/api/roadmap-submissions/'+submission.id+'/review','POST',{status,feedback:'Nhận xét'});
  assert.equal(submit().status,409);
  assert.equal(review('Yêu cầu sửa').status,200);
  assert.equal(submit().status,200);
  assert.equal(review('Đã duyệt').status,200);
  assert.equal(preview.scope('learner','u').roadmapSubmissions[0].status,'Đã duyệt');
  assert.equal(preview.scope('learner','other').roadmapSubmissions.length,0);
  assert.equal(save('other').status,409);
});
