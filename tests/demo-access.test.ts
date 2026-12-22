import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';

test('Внешняя демонстрация требует пароль до обращения к модели, healthcheck доступен', async () => {
  const app = await createApp('deepseek', 'test-demo-password');
  try {
    await app.init();
    const server = request(app.getHttpServer());
    await server.get('/healthz').expect(200, 'ok');
    await server.get('/api/meetings/mode').expect(401).expect('WWW-Authenticate', /Basic/);
    await server.post('/api/meetings/summarize').send({ text: 'Тест встречи' }).expect(401);
    await server.get('/api/meetings/mode').auth('demo', 'wrong').expect(401);
    const ok = await server
      .get('/api/meetings/mode')
      .auth('demo', 'test-demo-password')
      .expect(200);
    assert.deepEqual(ok.body, { mode: 'deepseek' });
  } finally {
    await app.close();
  }
});
