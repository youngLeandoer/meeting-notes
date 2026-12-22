import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index';

test('Worker защищает сайт и API, валидирует ввод и использует общий клиент модели', async () => {
  const nativeFetch = globalThis.fetch;
  const auth = 'Basic ' + btoa('demo:test-only-password-1234');
  const env = {
    DEMO_ACCESS_TOKEN: 'test-only-password-1234',
    CLOUDFLARE_API_TOKEN: 'test-token',
    CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    ASSETS: { fetch: async () => new Response('<html>Реплика</html>') },
    RATE_LIMITER: { limit: async () => ({ success: true }) },
  };
  let calls = 0;
  try {
    globalThis.fetch = async (target, options) => {
      calls++;
      assert.match(String(target), /^https:\/\/api\.cloudflare\.com\//);
      assert.equal(JSON.parse(String(options?.body)).model, '@cf/openai/gpt-oss-120b');
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                summary: 'Аня подготовит макет.',
                tasks: [
                  {
                    title: 'Подготовить макет',
                    owner: 'Аня',
                    deadline: null,
                    line: 1,
                  },
                ],
              }),
            },
          },
        ],
      });
    };
    const get = (path: string, authorized = false) =>
      new Request('https://example.test' + path, {
        headers: authorized ? { Authorization: auth } : {},
      });
    const post = (body: unknown, authorized = true) =>
      new Request('https://example.test/api/meetings/summarize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authorized ? { Authorization: auth } : {}),
        },
        body: JSON.stringify(body),
      });
    assert.equal((await worker.fetch(get('/healthz'), env)).status, 200);
    assert.equal((await worker.fetch(get('/'), env)).status, 401);
    assert.equal((await worker.fetch(get('/', true), env)).status, 200);
    assert.equal((await worker.fetch(get('/api/meetings/mode'), env)).status, 401);
    assert.deepEqual(await (await worker.fetch(get('/api/meetings/mode', true), env)).json(), {
      mode: 'cloudflare',
    });
    assert.equal((await worker.fetch(post({ text: 'Тест встречи' }, false), env)).status, 401);
    assert.equal((await worker.fetch(post({ text: '  ' }), env)).status, 400);
    assert.equal((await worker.fetch(post({ text: 'a'.repeat(30001) }), env)).status, 400);
    assert.equal((await worker.fetch(post({ text: 'Тест', extra: 1 }), env)).status, 400);
    assert.equal(calls, 0);
    const valid = await worker.fetch(post({ text: 'Аня подготовит макет.' }), env);
    assert.equal(valid.status, 200);
    assert.deepEqual(await valid.json(), {
      summary: 'Аня подготовит макет.',
      tasks: [
        {
          title: 'Подготовить макет',
          owner: 'Аня',
          deadline: null,
          source: 'Аня подготовит макет.',
        },
      ],
    });
    env.RATE_LIMITER.limit = async () => ({ success: false });
    assert.equal((await worker.fetch(post({ text: 'Тест встречи' }), env)).status, 429);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = nativeFetch;
  }
});
