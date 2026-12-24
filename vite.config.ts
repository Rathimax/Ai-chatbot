import path from 'path';
import { Readable } from 'stream';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { handleChatRequest, type ServerEnv } from './server/chatHandler';

// Dev-only middleware that serves /api/chat locally with the exact same
// rate-limiting, validation, and server-side API keys used in production.
const localApiPlugin = (env: Record<string, string>): Plugin => ({
  name: 'thinkai-local-api',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/api/chat', async (req, res) => {
      try {
        const protocol = 'http';
        const host = req.headers.host || 'localhost:3000';
        const url = `${protocol}://${host}/api/chat`;

        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === 'string') headers.set(key, value);
          else if (Array.isArray(value)) headers.set(key, value.join(', '));
        }

        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const body = req.method === 'POST' ? Buffer.concat(chunks) : undefined;

        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) abortController.abort();
        });

        const webReq = new Request(url, {
          method: req.method || 'GET',
          headers,
          body,
          signal: abortController.signal,
        });

        const serverEnv: ServerEnv = {
          GEMINI_API_KEY: env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY,
          GROQ_API_KEY: env.GROQ_API_KEY || env.VITE_GROQ_API_KEY,
          UPSTASH_REDIS_REST_URL: env.UPSTASH_REDIS_REST_URL,
          UPSTASH_REDIS_REST_TOKEN: env.UPSTASH_REDIS_REST_TOKEN,
          ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
          RATE_LIMIT_PER_MIN: env.RATE_LIMIT_PER_MIN,
          RATE_LIMIT_PER_HOUR: env.RATE_LIMIT_PER_HOUR,
          RATE_LIMIT_GLOBAL_DAILY: env.RATE_LIMIT_GLOBAL_DAILY,
        };

        const webRes = await handleChatRequest(webReq, serverEnv);

        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });

        if (webRes.body) {
          const nodeStream = Readable.fromWeb(webRes.body as any);
          nodeStream.on('error', () => {
            if (!res.writableEnded) res.end();
          });
          nodeStream.pipe(res);
        } else {
          res.end();
        }
      } catch (err: any) {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Local API error' }));
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [
      react(),
      localApiPlugin(env),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
        manifest: {
          name: 'ThinkAI Chatbot',
          short_name: 'ThinkAI',
          description: 'Advanced AI Chatbot Application',
          theme_color: '#ffffff',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: '/',
          orientation: 'portrait',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
  };
});
