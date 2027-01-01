import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
export function pwaBuild(): Plugin {
  return {
    name: 'ssi-private-safe-pwa',
    apply: 'build',
    async closeBundle() {
      const native = process.env.SSI_NATIVE_BUILD === '1';
      const root = path.resolve(native ? 'dist-native' : 'dist');
      if (native) return;
      const files = (await readdir(root, { recursive: true }))
        .map((n) => n.replaceAll('\\', '/'))
        .filter(
          (n) =>
            n === 'index.html' ||
            n === 'offline.html' ||
            n === 'manifest.webmanifest' ||
            (n.startsWith('assets/') && /\.(js|css|woff2)$/.test(n)) ||
            (n.startsWith('icons/') && /\.(png|svg)$/.test(n)),
        );
      const push = await readFile(path.resolve('scripts/push-worker.js'), 'utf8');
      const worker = await readFile(path.resolve('scripts/update-worker.js'), 'utf8');
      const hash = createHash('sha256').update(push).update(worker);
      for (const f of files.sort()) hash.update(await readFile(path.join(root, f)));
      const version = hash.digest('hex').slice(0, 16),
        urls = files.map((n) => '/' + n);
      const index = path.join(root, 'index.html');
      await writeFile(
        index,
        (await readFile(index, 'utf8')).replace(
          '</head>',
          `<meta name="ssi-build" content="${version}" /></head>`,
        ),
      );
      const source =
        `const VERSION=${JSON.stringify(version)},PREFIX='ssi-training-static-',CACHE=PREFIX+VERSION,FILES=${JSON.stringify(urls)},ALLOW=new Set(FILES);` +
        worker;
      await writeFile(path.join(root, 'sw.js'), source + '\n' + push);
      await writeFile(
        path.join(root, 'pwa-build.json'),
        JSON.stringify({ version, staticAssets: urls.length }),
      );
    },
  };
}
