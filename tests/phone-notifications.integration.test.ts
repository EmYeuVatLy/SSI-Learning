import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {api,createFixture,rootDb,row} from './helpers/qa.ts';

test('phone alerts only include the active unread inbox of the signed-in account',async()=>{
  const f=await createFixture();
  try {
    const ids:string[]=Array.from({length:6},()=>randomUUID());
    await row(rootDb.from('notifications').insert(ids.map((id,i)=>({
      id,recipient_id:i===1?f.peer.id:f.learner.id, title:'QA '+i,detail:'QA phone',
      target_space:i===2?'admin':'learner',link_path:'/hoc-vien',
      read_at:i===3?new Date().toISOString():null,
    }))).select('id'));
    for (const [i,state] of ['archive','trash'].entries()) {
      assert.equal((await api(f.learner,'/reports/inbox/state','POST',{kind:'notification',id:ids[i+4],state})).status,200);
    }
    const read=async(user:typeof f.learner)=>{
      const response=await api(user,'/auth/phone-notifications');
      assert.equal(response.status,200);
      assert.match(response.headers.get('cache-control')??'',/no-store/);
      const feed=await response.json();
      assert.equal(feed.userId,user.id);
      return feed.items.filter((item:{id:string})=>ids.includes(item.id)).map((item:{id:string})=>item.id);
    };
    assert.deepEqual(await read(f.learner),[ids[0]]);
    assert.deepEqual(await read(f.peer),[ids[1]]);
    assert.deepEqual(await read(f.admin),[]);
    assert.equal((await api(f.learner,'/reports/notifications/'+ids[0]+'/read','POST')).status,200);
    assert.deepEqual(await read(f.learner),[]);
    assert.equal((await api({...f.learner,cookie:''},'/auth/phone-notifications')).status,401);
  } finally {await f.cleanup();}
});
