import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,generateKeyPairSync} from 'node:crypto';
import {generateVAPIDKeys} from 'web-push';
import {api,createFixture,rootDb,row} from './helpers/qa.ts';
import {trustedEndpoint} from '../server/routes/push.ts';
import {execFileSync} from 'node:child_process';

test('push accepts only specific HTTPS push services',()=>{
  for(const url of ['https://web.push.apple.com/QAtoken','https://fcm.googleapis.com/fcm/send/qa:token','https://updates.push.services.mozilla.com/wpush/v2/abc']) assert(trustedEndpoint(url));
  for(const url of ['https://example.com/door','https://web.push.apple.com.evil.invalid/item','https://user@web.push.apple.com/example','https://fcm.googleapis.com/other','http://web.push.apple.com/t','https://web.push.apple.com:444/t']) assert(!trustedEndpoint(url));
});

test('device binding, session revocation, unread delivery, retry protection and one-use Android pairing',async()=>{
  const backup=process.env.SSI_WEB_PUSH_KEYS;
  process.env.SSI_WEB_PUSH_KEYS=JSON.stringify(generateVAPIDKeys());
  const f=await createFixture();
  const before=globalThis.fetch;
  const endpoint='https://web.push.apple.com/'+randomUUID();
  const subscription={endpoint,keys:{auth:randomBytes(16).toString('base64url'),p256dh:generateVAPIDKeys().publicKey}};
  const user=f.learner;
  const command=(action:string,data:object={})=>api(user,'/push/device/'+action,'POST',data);
  const makeNotification=async(read=false)=>{
    const record=await row<{id:string}>(rootDb.from('notifications').insert({
      recipient_id:user.id,target_space:'learner',title:'Private name',detail:'Test only',
      read_at:read?new Date().toISOString():null,link_path:'/hoc-vien/cham-cong',
    }).select('id').single());
    assert.match(record.id,/^[a-f0-9-]{36}$/);
    return execFileSync('docker',['exec','supabase_db_ssi-training-web','psql','-U','postgres','-At','-c',
      "select ticket from ssi_push.queue where notification_id='"+record.id+"'"],{encoding:'utf8'}).trim();
  };
  try {
    const calls:Request[]=[];
    globalThis.fetch=async(input,init)=>{
      if(String(input)===endpoint){calls.push(new Request(input,init));return new Response(null,{status:201});}
      return before(input,init);
    };
    assert.equal((await command('subscribe',{...subscription,endpoint:'https://other.invalid/'})).status,400);
    assert.equal((await command('subscribe',subscription)).status,200);
    assert.deepEqual(await (await command('status')).json(),{enabled:true});
    assert.deepEqual(await (await api(f.peer,'/push/device/status','POST',{})).json(),{enabled:false});
    const token=await makeNotification();
    assert(token);
    const deliver=(ticket:string)=>api(f.peer,'/push/deliver','POST',{ticket});
    assert.equal((await deliver(token)).status,200);
    assert.equal((await deliver(token)).status,404);
    assert.equal(calls.length,1);
    assert.equal(calls[0].headers.get('content-encoding'),'aes128gcm');
    assert.match(calls[0].headers.get('authorization')??'',/^vapid /);
    assert(!(await calls[0].text()).includes('Private name'));
    const stale=await makeNotification();
    await api(user,'/reports/notifications/mark-all-read','POST',{});
    assert.equal((await deliver(stale)).status,404);
    assert.equal(calls.length,1);
    assert.equal((await command('disable')).status,200);
    assert.equal(await makeNotification(),'');
    const pair=await (await command('pair')).json();
    const complete=()=>api(f.peer,'/push/complete','POST',{...subscription,ticket:pair.ticket});
    assert.equal((await complete()).status,200);
    assert.equal((await complete()).status,410);
    assert.equal((await command('test')).status,200);
    assert.equal((await command('test')).status,429);
    assert.equal((await user.db.rpc('rpc_phone_push',{p_action:'claim',p_input:{ticket:token}})).error?.code,'42501');
    const revoked=await makeNotification();
    assert.equal((await api(user,'/auth/logout','POST')).status,200);
    assert.equal((await deliver(revoked)).status,404);
    assert.equal(calls.length,2);
  } finally {
    globalThis.fetch=before;
    if(backup===undefined) delete process.env.SSI_WEB_PUSH_KEYS;
    else process.env.SSI_WEB_PUSH_KEYS=backup;
    await f.cleanup();
  }
});

test('Android uses FCM HTTP v1 for the current session and removes only an unregistered token',async()=>{
  const backup=process.env.SSI_FCM_ANDROID,before=globalThis.fetch;
  const f=await createFixture();
  const projectId='ssi-fcm-test',binding=randomUUID(),token=randomBytes(96).toString('base64url');
  const options={projectId,appId:'1:123:android:abc',senderId:'123',apiKey:'AIza'+'X'.repeat(35)};
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  process.env.SSI_FCM_ANDROID=JSON.stringify({...options,email:'push@ssi-fcm-test.iam.gserviceaccount.com',
    privateKey:privateKey.export({type:'pkcs8',format:'pem'})});
  const call=(action:string,data:object={})=>api(f.learner,'/push/device/'+action,'POST',data);
  const sub={token,binding,userId:f.learner.id};
  const sent:Request[]=[];
  let error='';
  try{
    globalThis.fetch=async(input,init)=>{
      if(String(input)==='https://oauth2.googleapis.com/token')return Response.json({access_token:'qa-only',expires_in:3600});
      if(String(input)==='https://fcm.googleapis.com/v1/projects/'+projectId+'/messages:send'){
        sent.push(new Request(input,init));
        return error?Response.json({error:{details:[{errorCode:error}]}},{status:404}):Response.json({name:'sent'});
      }
      return before(input,init);
    };
    assert.deepEqual(await (await call('android')).json(),{options});
    assert.equal((await call('fcm',{...sub,userId:f.peer.id})).status,400);
    assert.equal((await call('fcm',{...sub,token:'https://example.org'})).status,400);
    assert.equal((await call('fcm',sub)).status,200);
    assert.equal((await call('test')).status,200);
    const first=await sent[0].json();
    assert.equal(first.message.data.binding,binding);
    assert.equal(first.message.token,token);
    assert.equal(first.message.android.restricted_package_name,'vn.ssitraining.pilot');
    assert.equal(first.message.data.tag,'test');
    assert.equal(sent[0].headers.get('authorization'),'Bearer qa-only');
    const record=await row<{id:string}>(rootDb.from('notifications').insert({
      recipient_id:f.learner.id,target_space:'learner',title:'private title',detail:'private detail',link_path:'/hoc-vien/cham-cong'
    }).select('id').single());
    const ticket=execFileSync('docker',['exec','supabase_db_ssi-training-web','psql','-U','postgres','-At','-c',
      "select ticket from ssi_push.queue where notification_id='"+record.id+"'"],{encoding:'utf8'}).trim();
    assert.equal((await api(f.peer,'/push/deliver','POST',{ticket})).status,200);
    const automatic=await sent[1].json();
    assert.equal(automatic.message.data.tag,record.id);
    assert(!JSON.stringify(automatic).includes('private'));
    for(const code of ['NOT_FOUND','UNREGISTERED']){
      error=code;
      assert.equal((await call('fcm',sub)).status,200);
      assert.equal((await call('test')).status,code==='UNREGISTERED'?410:503);
      assert.deepEqual(await (await call('status')).json(),{enabled:code!=='UNREGISTERED'});
    }
  }finally{
    globalThis.fetch=before;
    if(backup===undefined)delete process.env.SSI_FCM_ANDROID;else process.env.SSI_FCM_ANDROID=backup;
    await f.cleanup();
  }
});
