import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';

test('FreeInference требует подтверждение тестовых данных и отправляет запрос только в бесплатную модель', async () => {
  const app = await createApp('freeinference');
  const nativeFetch = globalThis.fetch;
  const previous = process.env.FREEINFERENCE_API_KEY;
  process.env.FREEINFERENCE_API_KEY = 'test-key';
  let calls = 0;
  try {
    await app.init();
    globalThis.fetch = async (target, options) => {
      calls++;
      assert.equal(String(target), 'https://freeinference.org/v1/chat/completions');
      const body = JSON.parse(String(options?.body));
      assert.equal(body.model, 'deepseek-v4-flash');
      assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer test-key');
      return Response.json({
        choices: [
          { finish_reason: 'stop', message: { content: '{"summary":"Обсуждение.","tasks":[]}' } },
        ],
      });
    };
    const server = request(app.getHttpServer());
    await server.get('/api/meetings/mode').expect(200, { mode: 'freeinference' });
    await server.post('/api/meetings/summarize').send({ text: 'Тест встречи' }).expect(400);
    assert.equal(calls, 0);
    await server
      .post('/api/meetings/summarize')
      .set('X-Demo-Data-Confirmed', 'true')
      .send({ text: 'Тест встречи' })
      .expect(200);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = nativeFetch;
    if (previous === undefined) delete process.env.FREEINFERENCE_API_KEY;
    else process.env.FREEINFERENCE_API_KEY = previous;
    await app.close();
  }
});
