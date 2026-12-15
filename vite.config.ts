import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeManifestIcons: false,
        manifest: {
          id: basePath,
          name: 'AturKas & ServisNota — Keuangan Keluarga & Nota Servis',
          short_name: 'AturKas',
          description:
            'Aplikasi offline-first pengelolaan keuangan pribadi & keluarga (AturKas) serta nota servis elektronik (ServisNota) dengan auto-backup Google Drive.',
          lang: 'id',
          dir: 'ltr',
          theme_color: '#1d4ed8',
          background_color: '#f8fafc',
          display: 'standalone',
          orientation: 'any',
          start_url: basePath,
          scope: basePath,
          prefer_related_applications: false,
          categories: ['finance', 'business', 'productivity', 'utilities'],
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Buat Nota Servis Baru',
              short_name: 'Nota Baru',
              description: 'Catat servis elektronik pelanggan baru secara offline',
              url: `${basePath}?mode=servisnota&action=new-receipt`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Jadwal Servis & Belanja Alat',
              short_name: 'Jadwal',
              description: 'Lihat jadwal servis elektronik & daftar belanja alat',
              url: `${basePath}?mode=jadwal`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Pengeluaran Harian (AturKas)',
              short_name: 'Harian',
              description: 'Catat cepat rokok, bensin, jajan, dan belanja alat servis',
              url: `${basePath}?mode=harian`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Ringkasan Keuangan (AturKas)',
              short_name: 'AturKas',
              description: 'Pantau 5 pos alokasi & arus kas keluarga secara offline',
              url: `${basePath}?mode=aturkas&tab=ringkasan`,
              icons: [{ src: `${basePath}pwa-192x192.png`, sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/__\//, /\.zip$/],
          ignoreURLParametersMatching: [/.*/],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**', '**/*.zip'],
          manifestTransforms: [
            async (manifestEntries) => {
              const seen = new Set<string>();
              const manifest = [];
              for (const entry of manifestEntries) {
                const normalizedUrl = entry.url.replace(/^\.\//, '');
                if (!seen.has(normalizedUrl)) {
                  seen.add(normalizedUrl);
                  manifest.push({ ...entry, url: normalizedUrl });
                }
              }
              return { manifest, warnings: [] };
            },
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url, request }) =>
                request.mode !== 'navigate' &&
                url.origin === self.location.origin &&
                !url.pathname.startsWith('/api/') &&
                !url.pathname.endsWith('.zip'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'app-same-origin-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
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
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
