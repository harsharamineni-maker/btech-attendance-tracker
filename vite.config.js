import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
      const rawModel = (env.GEMINI_MODEL || process.env.GEMINI_MODEL || '')
        .trim()
        .replace(/^["']|["']$/g, '');
      if (rawModel) {
        process.env.GEMINI_MODEL = rawModel;
      }

      const routeMap = {
        '/api/parse-timetable': '/api/parse-timetable.js',
        '/api/parse-calendar': '/api/parse-calendar.js',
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
  plugins: [react(), tailwindcss(), localVisionApiPlugin(mode)],
}));
