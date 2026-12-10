import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Local Vite dev plugin that loads server-only env vars (.env / .env.local)
 * and routes POST /api/parse-timetable to api/parse-timetable.js without needing Vercel CLI.
 */
function localParseTimetablePlugin(mode) {
  return {
    name: 'local-parse-timetable-api',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), '');
      if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
      }
      if (env.GEMINI_MODEL && !process.env.GEMINI_MODEL) {
        process.env.GEMINI_MODEL = env.GEMINI_MODEL;
      }

      server.middlewares.use('/api/parse-timetable', async (req, res, next) => {
        if (!req.url || req.url === '/' || req.url.startsWith('/?')) {
          try {
            const mod = await server.ssrLoadModule('/api/parse-timetable.js');
            return await mod.default(req, res);
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                error: err?.message || 'Local serverless middleware error.',
              })
            );
            return undefined;
          }
        }
        return next();
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), localParseTimetablePlugin(mode)],
}));
