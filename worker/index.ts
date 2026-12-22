import { MAX_LENGTH } from '../shared/meeting';
import { CloudflareError, cloudflareSummarize } from '../server/meeting/cloudflare-client';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  RATE_LIMITER: { limit(value: { key: string }): Promise<{ success: boolean }> };
  DEMO_ACCESS_TOKEN?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
}

const noStore = { 'Cache-Control': 'no-store' };
function error(status: number, message: string) {
  return Response.json({ message }, { status, headers: noStore });
}

async function authorized(request: Request, token: string) {
  const header = request.headers.get('Authorization') ?? '';
  if (!header.startsWith('Basic ') || header.length > 1024) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(header)),
    crypto.subtle.digest('SHA-256', encoder.encode('Basic ' + btoa('demo:' + token))),
  ]);
  const x = new Uint8Array(a),
    y = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

async function readInput(request: Request): Promise<string | null> {
  const limit = 256 * 1024;
  if (Number(request.headers.get('Content-Length') ?? 0) > limit || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0,
    body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    const value: unknown = JSON.parse(body + decoder.decode());
    if (
      !value ||
      typeof value !== 'object' ||
      Object.keys(value).length !== 1 ||
      !('text' in value) ||
      typeof value.text !== 'string' ||
      value.text.length > MAX_LENGTH ||
      !value.text.trim()
    )
      return null;
    return value.text.trim();
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/healthz')
      return new Response('ok', {
        headers: { ...noStore, 'X-Replika-Version': 'indexed-json-v2' },
      });
    const token = env.DEMO_ACCESS_TOKEN?.trim();
    if (!token || token.length < 16 || !/^[\x21-\x7e]+$/.test(token))
      return error(503, 'Сервер не настроен. Обратитесь к владельцу приложения.');
    if (!(await authorized(request, token)))
      return new Response('Для демонстрации нужен пароль доступа.', {
        status: 401,
        headers: { ...noStore, 'WWW-Authenticate': 'Basic realm="Meeting Notes", charset="UTF-8"' },
      });
    if (path === '/api/meetings/mode' && request.method === 'GET')
      return Response.json({ mode: 'cloudflare' }, { headers: noStore });
    if (path === '/api/meetings/summarize' && request.method === 'POST') {
      const expected = request.headers.get('X-Meeting-Mode');
      if (expected && expected !== 'cloudflare')
        return error(409, 'Режим обработки изменился. Скопируйте текст и обновите страницу.');
      const text = await readInput(request);
      if (!text) return error(400, 'Проверьте текст встречи и его длину.');
      try {
        if (!(await env.RATE_LIMITER.limit({ key: 'demo' })).success)
          return error(429, 'Слишком много запросов. Попробуйте через минуту.');
        const result = await cloudflareSummarize(
          text,
          env.CLOUDFLARE_API_TOKEN,
          env.CLOUDFLARE_ACCOUNT_ID,
        );
        return Response.json(result, { headers: noStore });
      } catch (e) {
        return e instanceof CloudflareError
          ? error(e.status, e.message)
          : error(503, 'Сервис обработки сейчас недоступен. Попробуйте позже.');
      }
    }
    if (path.startsWith('/api/')) return error(404, 'Неизвестный маршрут.');
    return env.ASSETS.fetch(request);
  },
};
