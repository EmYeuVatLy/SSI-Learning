import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {mkdir,writeFile,copyFile,readFile,symlink,lstat,realpath} from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
const exec=promisify(execFile),root=process.cwd(),windows=process.platform==='win32';
const javaHome=process.env.JAVA_HOME||(windows?'D:/SSI-Mobile-Toolchain/java/jdk-21.0.13.1+2':''),sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT||(windows?'D:/SSI-Mobile-Toolchain/sdk':'');
if(!javaHome||!sdk)throw Error('Set JAVA_HOME and ANDROID_HOME to your verified local toolchain.');
let project=root;
if(windows){
 const link='D:/SSI-Mobile-Toolchain/project';await mkdir(path.dirname(link),{recursive:true});
 try{await lstat(link);}catch{await symlink(root,link,'junction');}
 if(await realpath(link)!==await realpath(root))throw Error('ASCII build junction belongs to a different project');project=link;
}
await writeFile(path.join(root,'android/local.properties'),'sdk.dir='+sdk.replaceAll('\\','/')+'\n');await mkdir('.review',{recursive:true});
const env={...process.env,JAVA_HOME:javaHome,ANDROID_HOME:sdk,ANDROID_SDK_ROOT:sdk,GRADLE_USER_HOME:process.env.GRADLE_USER_HOME||(windows?'D:/SSI-Mobile-Toolchain/gradle':undefined),JAVA_TOOL_OPTIONS:process.env.JAVA_TOOL_OPTIONS||(windows?'-Djavax.net.ssl.trustStoreType=Windows-ROOT -Djavax.net.ssl.trustStore=NONE -Dfile.encoding=UTF-8':'-Dfile.encoding=UTF-8')};
try{const result=await exec(path.join(javaHome,'bin',windows?'java.exe':'java'),['-jar',path.join(project,'android/gradle/wrapper/gradle-wrapper.jar'),'-p',path.join(project,'android'),'--no-daemon','assembleDebug','testDebugUnitTest'],{env,maxBuffer:8*1024*1024});await writeFile('.review/android-build.log',result.stdout+'\n'+result.stderr);}
catch(e){await writeFile('.review/android-build.log',String((e as {stdout?:string}).stdout||'')+'\n'+String((e as {stderr?:string}).stderr||''));throw Error('Android build failed; inspect .review/android-build.log. TLS verification remains enabled.');}
await mkdir('artifacts',{recursive:true});const output=path.resolve('artifacts/ssi-training-debug.apk');await copyFile('android/app/build/outputs/apk/debug/app-debug.apk',output);
const gradle=await readFile('android/app/build.gradle','utf8'),version=/versionName\s+"([^"]+)"/.exec(gradle)?.[1],versionCode=Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);if(!version||!versionCode)throw Error('Android version metadata missing');
const sourceCommit=(await exec('git',['rev-parse','HEAD'])).stdout.trim();
const bytes=await readFile(output),manifest={builtAt:new Date().toISOString(),type:'debug; internal development only',appId:'vn.ssitraining.pilot',version,versionCode,sourceCommit,minSdk:26,targetSdk:37,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),apk:output,physicalDeviceTested:false};
await writeFile('artifacts/android-build.json',JSON.stringify(manifest,null,2));console.log(JSON.stringify(manifest));
