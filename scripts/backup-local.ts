import 'dotenv/config';
import path from 'node:path';
import {createAdminClient} from '../server/supabase.ts';
import {resolveEnv} from '../server/env.ts';
import {backupLocal} from './lib/local-backup.ts';
const target=path.resolve('backups',new Date().toISOString().replaceAll(':','-'));
const manifest=await backupLocal(createAdminClient(resolveEnv()),target);
console.log(JSON.stringify({directory:target,files:manifest.files.length,tables:Object.keys(manifest.counts).length,dumpSha256:manifest.dumpSha256}));
