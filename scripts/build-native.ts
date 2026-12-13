import {build} from 'vite';import {readFile,writeFile,rm} from 'node:fs/promises';import path from 'node:path';
process.env.SSI_NATIVE_BUILD='1';await build({mode:'native'});
const file=path.resolve('dist-native/index.html');let html=await readFile(file,'utf8');
html=html.replace('</head>',`<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://faednefckmaiitumokki.supabase.co wss://faednefckmaiitumokki.supabase.co; frame-src 'self' https://faednefckmaiitumokki.supabase.co https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://docs.google.com https://drive.google.com; object-src 'none'; base-uri 'self'; form-action 'self'" /></head>`);
await writeFile(file,html);
// A native bundle never registers or ships a web service worker.
await rm(path.resolve('dist-native/sw.js'),{force:true});
