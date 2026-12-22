import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';

test('Groq использует только GPT-OSS-120B со строгим JSON и проверяет цитаты', async () => {
  const app = await createApp('groq');
  const nativeFetch = globalThis.fetch;
  const previous = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'test-key';
  let calls = 0;
  try {
    await app.init();
    globalThis.fetch = async (target, options) => {
      calls++;
      assert.equal(String(target), 'https://api.groq.com/openai/v1/chat/completions');
      const body = JSON.parse(String(options?.body));
      assert.equal(body.model, 'openai/gpt-oss-120b');
      assert.equal(body.response_format.json_schema.strict, true);
      assert.equal(body.include_reasoning, false);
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
                    evidence: 'Аня подготовит макет',
                  },
                ],
              }),
            },
          },
        ],
      });
    };
    const server = request(app.getHttpServer());
    await server.get('/api/meetings/mode').expect(200, { mode: 'groq' });
    const result = await server
      .post('/api/meetings/summarize')
      .set('X-Meeting-Mode', 'groq')
      .send({ text: 'Выпуск в пятницу. Аня подготовит макет.' })
      .expect(200);
    assert.deepEqual(result.body.tasks, [
      { title: 'Подготовить макет', owner: 'Аня', deadline: null },
    ]);
    assert.equal(calls, 1);
    globalThis.fetch = async () => new Response('provider diagnostic', { status: 429 });
    const limited = await server
      .post('/api/meetings/summarize')
      .set('X-Meeting-Mode', 'groq')
      .send({ text: 'Тест встречи' })
      .expect(503);
    assert.match(limited.body.message, /лимит/);
    assert.ok(!limited.text.includes('provider diagnostic'));
  } finally {
    globalThis.fetch = nativeFetch;
    if (previous === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous;
    await app.close();
  }
});
