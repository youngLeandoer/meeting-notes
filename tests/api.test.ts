import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';
import { MAX_LENGTH } from '../shared/meeting';

const route = '/api/meetings/summarize';
const meeting = 'Выпуск в пятницу. Дизайнер подготовит макет. Проверить форму до среды.';
const summary = 'Команда запланировала выпуск на пятницу.';
let app: Awaited<ReturnType<typeof createApp>>;
const originalFetch = globalThis.fetch;
const originalKey = process.env.DEEPSEEK_API_KEY;

before(async () => {
  process.env.DEEPSEEK_API_KEY = 'test-only';
  app = await createApp();
  await app.init();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});
after(async () => {
  await app.close();
  if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
  else process.env.DEEPSEEK_API_KEY = originalKey;
});

const post = (body: object) => request(app.getHttpServer()).post(route).send(body);

test('Пробелы, неверный тип, лишние поля и превышение лимита отклоняются до вызова модели', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error();
  };
  for (const body of [
    { text: ' \n\t ' },
    { text: 42 },
    { text: meeting, model: 'other' },
    { text: 'я'.repeat(MAX_LENGTH + 1) },
  ]) {
    await post(body).expect(400);
  }
  assert.equal(calls, 0);
});

test('Запрос доходит до модели один раз. В ответе остаются подтверждённые поля', async () => {
  let calls = 0;
  let sent: RequestInit | undefined;
  let url: string | undefined;
  globalThis.fetch = async (target, init) => {
    sent = init;
    url = String(target);
    calls++;
    const content = JSON.stringify({
      summary,
      tasks: [
        {
          title: 'Подготовить макет',
          owner: 'Дизайнер',
          deadline: 'в пятницу',
          evidence: 'Дизайнер подготовит макет.',
        },
        {
          title: 'Проверить форму',
          owner: 'Дизайнер',
          deadline: 'до среды',
          evidence: 'Проверить форму до среды.',
        },
      ],
    });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
  };
  const response = await post({ text: '  ' + meeting + '  ' })
    .expect(200)
    .expect('Cache-Control', 'no-store');
  assert.equal(calls, 1);
  assert.equal(url, 'https://api.deepseek.com/chat/completions');
  assert.equal(new Headers(sent?.headers).get('authorization'), 'Bearer test-only');
  const body = JSON.parse(String(sent?.body));
  assert.equal(body.model, 'deepseek-v4-pro');
  assert.equal(body.response_format.type, 'json_object');
  assert.equal(body.messages[0].role, 'system');
  assert.deepEqual(body.messages[1], { role: 'user', content: meeting });
  assert.deepEqual(response.body, {
    summary,
    tasks: [
      { title: 'Подготовить макет', owner: 'Дизайнер', deadline: null },
      { title: 'Проверить форму', owner: null, deadline: 'до среды' },
    ],
  });
});

test('Максимальный размер кириллического текста, пустой список задач', async () => {
  globalThis.fetch = async () =>
    Response.json({
      choices: [
        { finish_reason: 'stop', message: { content: JSON.stringify({ summary, tasks: [] }) } },
      ],
    });
  await post({ text: 'я'.repeat(MAX_LENGTH) }).expect(200, { summary, tasks: [] });
});

test('Невалидный ответ модели, обрыв и сбой провайдера безопасно обрабатываются', async () => {
  const failure = 'sensitive diagnostic';
  for (const [status, response] of [
    [502, Response.json({ choices: [{ finish_reason: 'stop', message: { content: '  ' } }] })],
    [502, Response.json({ choices: [{ finish_reason: 'length', message: { content: failure } }] })],
    [503, new Response(failure, { status: 429 })],
  ] as const) {
    globalThis.fetch = async () => response;
    const failureResponse = await post({ text: meeting }).expect(status);
    assert.ok(!failureResponse.text.includes(failure));
    assert.match(failureResponse.body.message, /[а-я]/);
  }
});

test('Без ключа сервис возвращает ошибку, демо самопроизвольно не включается', async () => {
  delete process.env.DEEPSEEK_API_KEY;
  const response = await post({ text: meeting }).expect(503);
  assert.match(response.body.message, /ключ/);
});
