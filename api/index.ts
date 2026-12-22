import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createApp } from '../server/app';

// Vercel calls this function for the HTML document and the two API routes.
// Static JavaScript, CSS and fonts are delivered by its CDN.
const routes: Record<string, string> = {
  home: '/',
  mode: '/api/meetings/mode',
  summarize: '/api/meetings/summarize',
  health: '/healthz',
};

let appPromise: ReturnType<typeof initialize> | undefined;
async function initialize() {
  const token = process.env.DEMO_ACCESS_TOKEN?.trim();
  if (
    process.env.LLM_PROVIDER !== 'cloudflare' ||
    !token ||
    token.length < 16 ||
    !process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    !/^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? '')
  ) {
    throw new Error('Missing demo configuration');
  }
  const app = await createApp('cloudflare', token);
  app.getHttpAdapter().get('/', async (_req: unknown, res: ServerResponse) => {
    try {
      const html = await readFile(join(process.cwd(), 'dist/web/index.html'), 'utf8');
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(html);
    } catch {
      res.statusCode = 503;
      res.end('Приложение временно недоступно.');
    }
  });
  await app.init();
  return app.getHttpAdapter().getInstance();
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.searchParams.get('__route');
  const direct = Object.values(routes).includes(url.pathname) ? url.pathname : undefined;
  const path = route && Object.hasOwn(routes, route) ? routes[route] : direct;
  if (!path) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }
  try {
    appPromise ??= initialize().catch((error) => {
      appPromise = undefined;
      throw error;
    });
    const app = await appPromise;
    req.url = path;
    app(req, res);
  } catch {
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ message: 'Сервер не настроен. Обратитесь к владельцу приложения.' }));
  }
}
