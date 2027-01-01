import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { apiApp } from '../../server/app.ts';
import { frontendSecurityHeaders } from '../../shared/security-headers.ts';
export async function pwaServer() {
  let generation = 0,
    origin = '';
  const root = path.resolve('dist');
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', origin);
      if (url.pathname.startsWith('/api/')) {
        const chunks: Buffer[] = [];
        for await (const part of req) chunks.push(Buffer.from(part));
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers))
          if (value) headers.set(key, Array.isArray(value) ? value.join(',') : value);
        const reply = await apiApp.fetch(
          new Request(url, {
            method: req.method,
            headers,
            body: ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : Buffer.concat(chunks),
          }),
          { ...process.env, APP_URL: origin },
        );
        res.statusCode = reply.status;
        reply.headers.forEach((v, k) => {
          if (k !== 'set-cookie') res.setHeader(k, v);
        });
        res.setHeader('set-cookie', reply.headers.getSetCookie());
        res.end(Buffer.from(await reply.arrayBuffer()));
        return;
      }
      let file = url.pathname === '/' ? '/index.html' : url.pathname;
      let bytes: Buffer;
      const absolute = path.resolve(root, '.' + file);
      if (!absolute.startsWith(root + path.sep)) throw Error('Invalid fixture path');
      try {
        bytes = await readFile(absolute);
      } catch {
        file = '/index.html';
        bytes = await readFile(path.join(root, 'index.html'));
      }
      if (generation && file === '/sw.js')
        bytes = Buffer.from(
          bytes
            .toString()
            .replace(/const VERSION="[a-f0-9]+"/, `const VERSION="qa-generation-${generation}"`),
        );
      if (generation && file === '/index.html')
        bytes = Buffer.from(
          bytes
            .toString()
            .replace(
              /name="ssi-build" content="[a-f0-9]+"/,
              `name="ssi-build" content="qa-generation-${generation}"`,
            ),
        );
      if (generation && file === '/pwa-build.json')
        bytes = Buffer.from(JSON.stringify({ version: 'qa-generation-' + generation }));
      const ext = path.extname(file),
        mime: Record<string, string> = {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.json': 'application/json',
          '.webmanifest': 'application/manifest+json',
          '.woff2': 'font/woff2',
          '.woff': 'font/woff',
          '.png': 'image/png',
        };
      res.setHeader('content-type', mime[ext] || 'application/octet-stream');
      res.setHeader('cache-control', 'no-store');
      for (const [k, v] of Object.entries(frontendSecurityHeaders(process.env.SUPABASE_URL)))
        res.setHeader(k, v);
      res.end(bytes);
    } catch {
      res.statusCode = 500;
      res.end('Isolated PWA fixture error');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No fixture port');
  origin = `http://localhost:${address.port}`;
  return {
    origin,
    update: () => generation++,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((e) => (e ? reject(e) : resolve()));
      }),
  };
}
