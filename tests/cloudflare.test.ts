import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';

test('Cloudflare использует GPT-OSS-120B и сверяет поручения по номерам реплик', async () => {
  const app = await createApp('cloudflare');
  const nativeFetch = globalThis.fetch;
  const previous = process.env.CLOUDFLARE_API_TOKEN;
  const previousAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  process.env.CLOUDFLARE_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
  process.env.CLOUDFLARE_API_TOKEN = 'test-key';
  let calls = 0;
  try {
    await app.init();
    globalThis.fetch = async (target, options) => {
      calls++;
      assert.equal(
        String(target),
        'https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions',
      );
      const body = JSON.parse(String(options?.body));
      assert.equal(body.model, '@cf/openai/gpt-oss-120b');
      assert.equal(body.max_tokens, 4096);
      assert.equal(body.reasoning_effort, 'low');
      assert.deepEqual(body.response_format, { type: 'json_object' });
      assert.equal(body.messages[1].content, '1 Выпуск в пятницу. Аня подготовит макет.');
      assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer test-key');
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                summary: 'Выпуск в пятницу.',
                tasks: [
                  {
                    title: 'Подготовить макет',
                    owner: 'Аня',
                    deadline: 'в пятницу',
                    line: 1,
                  },
                ],
              }),
            },
          },
        ],
      });
    };
    const server = request(app.getHttpServer());
    await server.get('/api/meetings/mode').expect(200, { mode: 'cloudflare' });
    const result = await server
      .post('/api/meetings/summarize')
      .set('X-Meeting-Mode', 'cloudflare')
      .send({ text: 'Выпуск в пятницу. Аня подготовит макет.' })
      .expect(200);
    assert.deepEqual(result.body.tasks, [
      {
        title: 'Подготовить макет',
        owner: 'Аня',
        deadline: null,
        source: 'Выпуск в пятницу. Аня подготовит макет.',
      },
    ]);
    assert.equal(calls, 1);
    globalThis.fetch = async () =>
      Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '{"summary":"Обсудили продажи.","tasks":[]}' },
          },
        ],
      });
    const noTasks = await server
      .post('/api/meetings/summarize')
      .set('X-Meeting-Mode', 'cloudflare')
      .send({ text: 'Обсудили продажи. Новых поручений не было.' })
      .expect(200);
    assert.deepEqual(noTasks.body, { summary: 'Обсудили продажи.', tasks: [] });
    globalThis.fetch = async () => new Response('provider diagnostic', { status: 429 });
    const limited = await server
      .post('/api/meetings/summarize')
      .set('X-Meeting-Mode', 'cloudflare')
      .send({ text: 'Тест встречи' })
      .expect(503);
    assert.match(limited.body.message, /лимит/);
    assert.ok(!limited.text.includes('provider diagnostic'));
  } finally {
    globalThis.fetch = nativeFetch;
    if (previous === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = previous;
    if (previousAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = previousAccount;
    await app.close();
  }
});
