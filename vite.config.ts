import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {createHash} from 'node:crypto';
import windowsRelease from './shared/windows-release.json' with {type:'json'};
import androidPackage from './shared/android-package.json' with {type:'json'};
import path from 'path';
import {defineConfig} from 'vite';
import {pwaBuild} from './scripts/pwa-build.ts';

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'ssi-desktop-and-android-downloads',
        apply: 'build',
        writeBundle(options) {
          if (process.env.SSI_NATIVE_BUILD === '1') return;
          const destination = path.join(options.dir ?? 'dist', 'downloads');
          fs.mkdirSync(destination, {recursive:true});
          for(const {name,sha256} of [windowsRelease,androidPackage]){
            const file = path.resolve('downloads', name);
            if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha256)
              throw new Error('Checksum mismatch for ' + name);
            fs.copyFileSync(file,path.join(destination, name));
          }
        },
      },
      pwaBuild(),
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build:{outDir:process.env.SSI_NATIVE_BUILD==='1'?'dist-native':'dist'},
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      fs: {strict:true,deny:['**/.env*','**/*.env','**/.dev.vars*','**/.git/**','**/.review/**','**/.cache/**','**/backups/**','**/server/**','**/scripts/**','**/supabase/**','**/tests/**','**/*.pem','**/*.crt']},
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {ignored:['**/.review/**','**/backups/**','**/.cache/**','**/test-results/**','**/playwright-report/**']},
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  };
});
