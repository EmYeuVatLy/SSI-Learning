import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import type {SupabaseClient} from '@supabase/supabase-js';
export const exec=promisify(execFile);
export const sourceContainer='supabase_db_ssi-training-web';
export const sha=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
export function within(root:string,relative:string){const resolved=path.resolve(root,relative);if(!resolved.startsWith(path.resolve(root)+path.sep))throw new Error('Đường dẫn ngoài thư mục sao lưu');return resolved;}
export interface Manifest {format:1;createdAt:string;dumpSha256:string;counts:Record<string,number>;files:Array<{storagePath:string;localPath:string;mime:string;sha256:string;size:number}>}
export async function tableCounts(container:string):Promise<Record<string,number>>{
 const sql=`SELECT format('%I.%I',schemaname,tablename) FROM pg_tables WHERE schemaname IN ('public','auth') ORDER BY 1`;
 const list=await exec('docker',['exec',container,'psql','-U','postgres','-d','postgres','-Atc',sql]);
 const counts:Record<string,number>={};for(const table of list.stdout.trim().split(/\r?\n/).filter(Boolean)){
   const r=await exec('docker',['exec',container,'psql','-U','postgres','-d','postgres','-Atc',`SELECT count(*) FROM ${table}`]);counts[table]=Number(r.stdout.trim());
 }return counts;
}
export async function backupLocal(admin:SupabaseClient,directory:string):Promise<Manifest>{
 // Stop the app and job runner first. Refuse a backup if file metadata changes mid-copy.
 await mkdir(directory,{recursive:true});
 const counts=await tableCounts(sourceContainer);
 const dump=await exec('docker',['exec',sourceContainer,'pg_dump','-U','postgres','-d','postgres','-Fc','--no-owner'],{encoding:'buffer',maxBuffer:128*1024*1024});
 await writeFile(within(directory,'database.dump'),dump.stdout);
 const manifest:Manifest={format:1,createdAt:new Date().toISOString(),dumpSha256:sha(dump.stdout),counts,files:[]};
 let offset=0;
 while(true){
   const result=await admin.from('file_objects').select('storage_path,mime_type,size_bytes').not('uploaded_at','is',null).order('id').range(offset,offset+499);
   if(result.error)throw new Error(result.error.message);
   for(const file of result.data??[]){
     const response=await admin.storage.from('ssi-private-files').download(file.storage_path);if(response.error)throw new Error(response.error.message);
     const bytes=new Uint8Array(await response.data.arrayBuffer());if(bytes.length!==Number(file.size_bytes))throw new Error('Dung lượng tệp nguồn không khớp metadata');
     const localPath='storage/'+sha(Buffer.from(file.storage_path))+'.bin';await mkdir(path.dirname(within(directory,localPath)),{recursive:true});await writeFile(within(directory,localPath),bytes);
     manifest.files.push({storagePath:file.storage_path,localPath,mime:file.mime_type,sha256:sha(bytes),size:bytes.length});
   }
   if((result.data?.length??0)<500)break;offset+=500;
 }
 const after=await tableCounts(sourceContainer);
 if(JSON.stringify(counts)!==JSON.stringify(after))throw new Error('Dữ liệu nguồn thay đổi khi sao lưu; tạm dừng ghi rồi chạy lại.');
 await writeFile(within(directory,'manifest.json'),JSON.stringify(manifest,null,2));return manifest;
}
export async function verifyBackup(directory:string){
 const m=JSON.parse(await readFile(within(directory,'manifest.json'),'utf8')) as Manifest;
 if(m.format!==1 || sha(await readFile(within(directory,'database.dump')))!==m.dumpSha256)throw new Error('Checksum bản sao lưu database sai');
 for(const f of m.files)if(sha(await readFile(within(directory,f.localPath)))!==f.sha256)throw new Error('Checksum bản sao lưu tệp sai');
 return m;
}
