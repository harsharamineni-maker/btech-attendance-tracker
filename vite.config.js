import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const LOCAL_MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB local dev safety cap

/**
 * Read request stream cleanly into a UTF-8 string up to LOCAL_MAX_BODY_BYTES.
 */
function readRawBody(req, maxBytes = LOCAL_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        const err = new Error('Request payload exceeds 12 MB local dev limit.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Local Vite dev plugin that loads ALL .env / .env.local secrets (including GEMINI_API_KEY)
 * and routes /api/parse-timetable and /api/parse-calendar directly to their Vercel handlers
 * with Vercel-compatible req.body, res.status(), and res.json() helpers.
 */
function localVisionApiPlugin(mode) {
  return {
    name: 'local-vision-api-middleware',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), '');
      const rawKey = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '')
        .trim()
        .replace(/^["']|["']$/g, '');
      if (rawKey) {
        process.env.GEMINI_API_KEY = rawKey;
      }
      const envKeys = [
        'GEMINI_MODEL',
        'VITE_FIREBASE_PROJECT_ID',
        'FIREBASE_PROJECT_ID',
        'VITE_ADMIN_UID',
        'ADMIN_UID',
        'ADMIN_EMAILS',
        'VAPID_PUBLIC_KEY',
        'VITE_VAPID_PUBLIC_KEY',
        'VAPID_PRIVATE_KEY',
        'VAPID_SUBJECT',
        'CRON_SECRET',
        'FIREBASE_SERVICE_ACCOUNT_JSON',
      ];
      for (const k of envKeys) {
        const cleaned = (env[k] || process.env[k] || '').trim().replace(/^["']|["']$/g, '');
        if (cleaned) process.env[k] = cleaned;
      }

      const routeMap = {
        '/api/parse-timetable': '/api/parse-timetable.js',
        '/api/parse-calendar': '/api/parse-calendar.js',
        '/api/mascot-daily': '/api/mascot-daily.js',
        '/api/mascot-chat': '/api/mascot-chat.js',
        '/api/parse-prof-sheet': '/api/parse-prof-sheet.js',
        '/api/push-subscribe': '/api/push-subscribe.js',
        '/api/cron-notify': '/api/cron-notify.js',
        '/api/admin-notify': '/api/admin-notify.js',
        '/api/admin-calendar': '/api/admin-calendar.js',
        '/api/admin-save-pack': '/api/admin-save-pack.js',
        '/api/admin-sync-pack': '/api/admin-sync-pack.js',
        '/api/admin-impersonate': '/api/admin-impersonate.js',
      };

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const modulePath = routeMap[pathname];
        if (!modulePath) {
          return next();
        }

        // Attach Vercel-compatible res.status() and res.json() helpers
        res.status = (code) => {
          res.statusCode = code;
          return res;
        };
        res.json = (data) => {
          if (!res.headersSent) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(data));
          }
          return res;
        };

        try {
          if (req.method === 'POST' && req.body === undefined) {
            const raw = (await readRawBody(req)).trim();
            if (!raw) {
              req.body = {};
            } else {
              try {
                req.body = JSON.parse(raw);
              } catch {
                return res.status(400).json({
                  error: 'Invalid JSON request body.',
                  code: 'INVALID_JSON',
                });
              }
            }
          }

          const mod = await server.ssrLoadModule(modulePath);
          return await mod.default(req, res);
        } catch (err) {
          const status = err?.statusCode || 500;
          return res.status(status).json({
            error: err?.message || `Local API middleware error (${pathname}).`,
            code: 'LOCAL_MIDDLEWARE_ERROR',
          });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  build: {
    cssMinify: 'esbuild',
  },
  plugins: [
    react(),
    tailwindcss(),
    localVisionApiPlugin(mode),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon-32x32.png',
        'favicon.png',
        'apple-touch-icon.png',
        'brand-mark.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'notif-icon.png',
        'notif-badge.png',
      ],
      manifest: {
        id: '/',
        name: 'Bunkly — 75% Attendance Tracker',
        short_name: 'Bunkly',
        description:
          'Subject-wise 75% B.Tech attendance tracker with AI timetable, 3D Astrolabe, and offline support.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#080A07',
        background_color: '#080A07',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
        globIgnores: ['**/mascot/**/sheet*.*', '**/mascot/sheet*.*', '**/reference/**', '**/logo.png'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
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
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
}));
