import {importPKCS8,SignJWT} from 'jose';
import {z} from 'zod';
import type {AppEnvBindings} from './env.ts';

// Only return public Android SDK options to the signed-in app.
const configSchema=z.object({
  projectId:z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  senderId:z.string().regex(/^\d+$/),appId:z.string().regex(/^1:\d+:android:[a-f0-9]+$/),
  apiKey:z.string().regex(/^AIza[\w-]{35}$/),
  email:z.string().email(),privateKey:z.string().startsWith('-----BEGIN PRIVATE KEY-----'),
});
type Config=z.infer<typeof configSchema>;
function config(env:AppEnvBindings) {
  try {
    const c=configSchema.parse(JSON.parse(env.SSI_FCM_ANDROID||'{}'));
    if(c.appId.split(':')[1]!==c.senderId||!c.email.endsWith('@'+c.projectId+'.iam.gserviceaccount.com'))return null;
    return c;
  }catch{return null;}
}
export function androidOptions(env:AppEnvBindings){
  const c=config(env);
  return c?{projectId:c.projectId,senderId:c.senderId,appId:c.appId,apiKey:c.apiKey}:null;
}
export const fcmRegistration=z.object({
  token:z.string().min(32).max(2048).regex(/^[\w.:-]+$/),binding:z.uuid(),userId:z.uuid(),
}).strict();
const oauth='https://oauth2.googleapis.com/token';
let cached:{email:string;token:string;until:number}|undefined;
async function bearer(c:Config) {
  if(cached?.email===c.email && cached.until>Date.now())return cached.token;
  const key=await importPKCS8(c.privateKey,'RS256');
  const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/firebase.messaging'})
    .setProtectedHeader({alg:'RS256'}).setIssuer(c.email).setAudience(oauth).setIssuedAt().setExpirationTime('55m').sign(key);
  const r=await fetch(oauth,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if(!r.ok)throw new Error('Messaging authorization failed');
  const result=z.object({access_token:z.string().min(1),expires_in:z.number()}).parse(await r.json());
  cached={email:c.email,token:result.access_token,until:Date.now()+(result.expires_in-120)*1000};
  return result.access_token;
}

export async function sendFcm(env:AppEnvBindings,token:string,binding:string,body:string,tag:string) {
  const c=config(env);
  if(!c||!fcmRegistration.shape.token.safeParse(token).success||!z.uuid().safeParse(binding).success)throw Error('Invalid FCM registration');
  const access=await bearer(c);
  // A data message lets the app check the current login before posting to Android.
  const response=await fetch('https://fcm.googleapis.com/v1/projects/'+c.projectId+'/messages:send',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
    body:JSON.stringify({message:{token,data:{binding,body,tag},
      android:{priority:'HIGH',ttl:'1200s',restricted_package_name:'vn.ssitraining.pilot'}}}),
  });
  if(response.ok)return 200;
  if(response.status===401)cached=undefined;
  const result=await response.json().catch(()=>null);
  // A project-level 404 is not evidence that the registration expired.
  return Array.isArray(result?.error?.details)&&result.error.details.some((d:{errorCode?:string})=>d?.errorCode==='UNREGISTERED')?410:503;
}
