import type {Database} from '../server/database.types.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture, api, row, rootDb} from './helpers/qa.ts';

test('batch approval checks scope, revisions and corrections, keeps the original check-in decision and audits each row',async()=>{
  const f=await createFixture();
  try {
    const clock=async(user:typeof f.admin,action='clock-in')=>{
      const response=await api(user,'/attendance/'+action,'POST');
      assert.equal(response.status,200);
      const {id,revision}= (await response.json()).record;
      return {id:String(id),revision:Number(revision)};
    };
    const get=(id:string)=>row<Database['public']['Tables']['attendance_records']['Row']>(rootDb.from('attendance_records').select('*').eq('id',id).single());
    const first=await clock(f.learner);
    const second=await clock(f.peer);
    const both=[first,second].sort((a,b)=>a.id.localeCompare(b.id));
    const bulk=(user:typeof f.admin,records=both)=>api(user,'/attendance/verify-bulk','POST',{
      records,evidence:'Đối chiếu tại chi nhánh QA',reason:'Đúng theo bản khai QA',
    });
    assert.equal((await bulk(f.manager)).status,403);
    assert.equal((await bulk(f.learner)).status,403);
    assert.equal((await bulk(f.admin,[first,first])).status,400);
    await row(rootDb.from('attendance_records').update({user_id:f.admin.id}).eq('id',first.id).select('id'));
    assert.equal((await bulk(f.admin,[first])).status,403);
    await row(rootDb.from('attendance_records').update({user_id:f.learner.id}).eq('id',first.id).select('id'));
    assert.equal((await bulk(f.admin,[both[0],{...both[1],revision:42}])).status,409);
    assert.equal((await get(both[0].id)).check_in_status,'Chờ duyệt');
    const saved=await bulk(f.mentor);
    assert.equal(saved.status,200,JSON.stringify(await saved.clone().json()));
    assert.deepEqual(await saved.json(),{verified:2});
    const prior=await get(first.id);
    assert.equal(prior.check_in_verified_by,f.mentor.id);
    assert.equal(prior.verified_clock_in,prior.self_clock_in);
    assert.equal(prior.check_out_status,'Chưa bấm');
    assert.equal(prior.verified_clock_out,null);
    assert.equal((await bulk(f.mentor)).status,409);
    const out=await clock(f.learner,'clock-out');
    const other=await clock(f.peer,'clock-out');
    const request=await api(f.peer,'/attendance/'+other.id+'/correction-request','POST',{requestedIn:'08:00',reason:'Đề nghị xem lại'});
    assert.equal(request.status,201);
    assert.equal((await bulk(f.admin,[out,other])).status,409);
    assert.equal((await get(out.id)).check_out_status,'Chờ duyệt');
    await row(rootDb.from('intake_mentors').update({is_active:false}).eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id).select('id'));
    assert.equal((await bulk(f.mentor,[out])).status,403);
    assert.equal((await bulk(f.admin,[out])).status,200);
    const after=await get(out.id);
    assert.equal(after.check_in_verified_at,prior.check_in_verified_at);
    assert.equal(after.check_in_verified_by,f.mentor.id);
    assert.equal(after.conclusion,prior.conclusion);
    assert.equal(after.check_out_verified_by,f.admin.id);
    assert.equal(after.verified_clock_out,after.self_clock_out);
    const audits=await row(rootDb.from('audit_logs').select('id').in('entity_id',both.map(r=>r.id)).eq('action','VERIFY_ATTENDANCE'));
    assert.equal(audits.length,3);
  } finally {await f.cleanup();}
});
