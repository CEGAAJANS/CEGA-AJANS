import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {buildSync} from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {fetchKtffPlayerPhoto, lookupKtffPlayerLive} from './api/ktffPlayerScraper';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and bundles Cloudflare Pages _worker.js
      // so root-relative assets and dynamic social share OG tags work in production builds.
      {
        name: 'ktff-player-dev-api',
        configureServer(server) {
          server.middlewares.use('/api/ktff-player-photo', async (req, res, next) => {
            if (req.method !== 'GET') {
              next();
              return;
            }
            try {
              const reqUrl = new URL(req.url || '/', 'http://localhost');
              const rawPhotoUrl = (reqUrl.searchParams.get('url') || '').trim();
              if (!rawPhotoUrl) {
                res.statusCode = 400;
                res.end('Missing url parameter');
                return;
              }
              const result = await fetchKtffPlayerPhoto(rawPhotoUrl);
              if (!result) {
                res.statusCode = 404;
                res.end('Photo unavailable');
                return;
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', result.contentType);
              res.setHeader('Cache-Control', 'public, max-age=86400');
              res.end(Buffer.from(result.bytes));
            } catch {
              res.statusCode = 502;
              res.end('Photo fetch failed');
            }
          });

          server.middlewares.use('/api/ktff-player', async (req, res, next) => {
            if (req.method !== 'GET') {
              next();
              return;
            }
            try {
              const reqUrl = new URL(req.url || '/', 'http://localhost');
              const name = (reqUrl.searchParams.get('name') || '').trim();
              const club = (reqUrl.searchParams.get('club') || '').trim();
              if (!name) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(JSON.stringify({found: false, player: null}));
                return;
              }
              const player = await lookupKtffPlayerLive(name, club || undefined);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.end(JSON.stringify({found: Boolean(player), player}));
            } catch {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({found: false, player: null}));
            }
          });
        },
      },
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const workerEntry = path.resolve(__dirname, 'cloudflare/pages-worker.ts');
          if (fs.existsSync(distDir) && fs.existsSync(workerEntry)) {
            buildSync({
              entryPoints: [workerEntry],
              outfile: path.resolve(distDir, '_worker.js'),
              bundle: true,
              format: 'esm',
              target: 'es2022',
              minify: true,
            });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'X-Robots-Tag': 'noai, noimageai',
      },
    },
    preview: {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'X-Robots-Tag': 'noai, noimageai',
      },
    },
  };
});
