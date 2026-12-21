import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';

let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});

test('only an admin can delete a confirmed archived account and reuse its identifiers',async()=>{
  const tag=randomUUID().slice(0,12);
  const body={username:'qa.'+tag,code:'QA-'+tag,fullName:'QA deletion',role:'admin',password:randomUUID(),googleEmail:tag+'@qa.ssi.invalid'};
  const create=async()=>{
    const response=await api(f.admin,'/admin/users','POST',body);
    assert.equal(response.status,201,await response.clone().text());
    return (await response.json()).userId as string;
  };
  let id=await create();
  try{
    const path='/admin/users/'+id;
    const data={code:body.code.toUpperCase(),reason:'QA delete old account'};
    const remove=(actor=f.admin,input=data)=>api(actor,path+'/delete','POST',input);
    assert.equal((await api(f.admin,'/admin/users/'+f.admin.id+'/delete','POST',data)).status,400);
    assert.equal((await remove()).status,409);
    assert.equal((await api(f.admin,path+'/archive','POST',data)).status,200);
    for(const actor of [f.mentor,f.learner,f.manager])assert.equal((await remove(actor)).status,403);
    const denied=await f.learner.db.rpc('rpc_delete_archived_user',{p_target:id,p_code:data.code,p_reason:data.reason});
    assert.equal(denied.error?.code,'42501');
    assert.equal((await remove(f.admin,{...data,code:'wrong'})).status,400);
    assert.equal((await remove(f.admin,{...data,reason:' '})).status,400);
    await row(rootDb.from('audit_logs').insert({actor_id:id,entity_id:id,action:'QA_PRIOR',entity_type:'profile'}).select('id').single());
    const deleted=await remove();
    assert.equal(deleted.status,200,await deleted.clone().text());
    assert.equal((await remove()).status,404);
    assert.equal((await rootDb.auth.admin.getUserById(id)).error?.status,404);
    assert.deepEqual(await row(rootDb.from('profiles').select('id').eq('id',id)),[]);
    assert.deepEqual(await row(rootDb.from('auth_login_aliases').select('username').eq('user_id',id)),[]);
    assert.deepEqual(await row(rootDb.from('audit_logs').select('actor_id,reason').eq('entity_id',id).eq('action','DELETE_USER').single()),{actor_id:f.admin.id,reason:data.reason});
    assert.deepEqual(await row(rootDb.from('audit_logs').select('actor_id,deleted_actor_id').eq('entity_id',id).eq('action','QA_PRIOR').single()),{actor_id:null,deleted_actor_id:id});
    await rootDb.from('audit_logs').delete().eq('entity_id',id).eq('action','QA_PRIOR');
    const previous=id;
    id=await create();
    assert.notEqual(id,previous);
  }finally{
    await rootDb.from('audit_logs').delete().eq('entity_id',id).eq('action','QA_PRIOR');
    await rootDb.auth.admin.deleteUser(id);
  }
});

test('a shared course calendar entry prevents deletion and rolls back personal changes',async()=>{
  const id=f.peer.id, path='/admin/users/'+id;
  const data={code:f.peer.username,reason:'QA rollback'};
  const events=await row(rootDb.from('calendar_entries').insert(['personal','course'].map(visibility=>({
    owner_id:id,visibility,course_id:f.courseId,kind:'Ghi chú',title:'QA calendar',starts_at:new Date().toISOString(),
  }))).select('id'));
  assert.equal((await api(f.admin,path+'/archive','POST',data)).status,200);
  const response=await api(f.admin,path+'/delete','POST',data);
  assert.equal(response.status,409,await response.clone().text());
  assert.equal((await response.json()).error,'LINKED');
  assert.equal((await row(rootDb.from('calendar_entries').select('id').in('id',events.map(e=>e.id)))).length,2);
  assert.equal((await rootDb.auth.admin.getUserById(id)).data.user?.id,id);
  assert.deepEqual(await row(rootDb.from('audit_logs').select('id').eq('action','DELETE_USER').eq('entity_id',id)),[]);
});
