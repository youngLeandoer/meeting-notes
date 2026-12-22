import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../server/app';

let app: Awaited<ReturnType<typeof createApp>>;
const nativeFetch = globalThis.fetch;
const route = '/api/meetings/summarize';
const text = 'Выпуск в пятницу. Дизайнер подготовит макет, аналитик проверит цифры до среды.';

before(async () => {
  app = await createApp('ollama');
  await app.init();
});

afterEach(() => {
  globalThis.fetch = nativeFetch;
});
after(async () => {
  await app.close();
});

function submit() {
  return request(app.getHttpServer()).post(route).set('X-Meeting-Mode', 'ollama').send({ text });
}

test('В локальном режиме запрос адресован только Ollama, ключ облака не передаётся', async () => {
  let url = '';
  let init: RequestInit | undefined;
  const response = JSON.stringify({
    summary: 'Выпуск запланирован на пятницу.',
    tasks: [
      {
        title: 'Подготовить макет',
        owner: 'Дизайнер',
        deadline: 'в пятницу',
        evidence: 'Дизайнер подготовит макет.',
      },
      {
        title: 'Проверить цифры',
        owner: 'аналитик',
        deadline: 'до среды',
        evidence: 'аналитик проверит цифры до среды',
      },
    ],
  });
  globalThis.fetch = async (target, options) => {
    url = String(target);
    init = options;
    return Response.json({ response, done: true, done_reason: 'stop' });
  };
  await request(app.getHttpServer()).get('/api/meetings/mode').expect(200, { mode: 'ollama' });
  const result = await submit().expect(200);
  assert.equal(url, 'http://127.0.0.1:11434/api/generate');
  assert.equal(new Headers(init?.headers).get('authorization'), null);
  assert.equal(init?.redirect, 'error');
  const body = JSON.parse(String(init?.body));
  assert.equal(body.model, 'deepseek-r1:8b');
  assert.ok(body.prompt.includes(text));
  assert.ok(body.format.properties.tasks);
  assert.equal(body.stream, false);
  assert.deepEqual(result.body.tasks, [
    { title: 'Подготовить макет', owner: 'Дизайнер', deadline: null },
    { title: 'Проверить цифры', owner: 'аналитик', deadline: 'до среды' },
  ]);
});

test('При смене режима устаревшая вкладка не отправляет встречу другой модели', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error();
  };
  await request(app.getHttpServer())
    .post(route)
    .set('X-Meeting-Mode', 'deepseek')
    .send({ text })
    .expect(409);
  assert.equal(calls, 0);
});

test('При недоступности Ollama нет перехода к внешнему API', async () => {
  const urls: string[] = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    throw new Error('network');
  };
  const result = await submit().expect(503);
  assert.match(result.body.message, /Запустите/);
  assert.deepEqual(urls, ['http://127.0.0.1:11434/api/generate']);
});

test('Явные ошибки при отсутствии модели, усечении и некорректном ответе', async () => {
  globalThis.fetch = async () => new Response(null, { status: 404 });
  await submit().expect(503);
  globalThis.fetch = async () =>
    Response.json({ done: true, done_reason: 'length', response: '{}' });
  await submit().expect(400);
  globalThis.fetch = async () => Response.json({ done: true, done_reason: 'stop', response: '{}' });
  await submit().expect(502);
});

test('Два одновременных запроса одного текста разделяют обработку, после неё возможен новый запуск', async () => {
  const { OllamaService } = await import('../server/meeting/ollama.service');
  const service = new OllamaService();
  let calls = 0;
  let ready!: () => void;
  const wait = new Promise<void>((resolve) => {
    ready = resolve;
  });
  globalThis.fetch = async () => {
    calls++;
    await wait;
    return Response.json({
      response: JSON.stringify({ summary: 'Отчёт', tasks: [] }),
      done: true,
      done_reason: 'stop',
    });
  };
  const first = service.summarize(text);
  const second = service.summarize(text);
  assert.equal(calls, 1);
  ready();
  assert.deepEqual(await first, await second);
  await service.summarize(text);
  assert.equal(calls, 2);
});

test('Длинный текст: сначала отбор реплик, потом единый итог с окончательным сроком', async () => {
  const { LOCAL_PART_LENGTH } = await import('../shared/meeting');
  const filler = 'Обсуждение показателей. '.repeat(Math.ceil(LOCAL_PART_LENGTH / 20));
  const longText =
    'Аня: Пришлю макет в пятницу.\n' + filler + '\nАня: Поправка, пришлю макет завтра.';
  let selections = 0;
  let finals = 0;
  globalThis.fetch = async (_, options) => {
    const body = JSON.parse(String(options?.body));
    if (body.format.properties.lines) {
      selections++;
      // Имитируем отбор всех реплик части.
      const user = body.prompt.split('<｜User｜>')[1].split('<｜Assistant｜>')[0];
      const lines = user.split('\n').map((_: string, i: number) => i + 1);
      return Response.json({
        response: JSON.stringify({ lines }),
        done: true,
        done_reason: 'stop',
      });
    }
    finals++;
    const user = body.prompt.split('<｜User｜>')[1].split('<｜Assistant｜>')[0];
    const last = user.split('\n').find((line: string) => line.includes('Поправка'));
    assert.ok(last);
    assert.ok(user.includes('в пятницу'));
    const number = Number(last.split(' ')[0]);
    return Response.json({
      response: JSON.stringify({
        summary: 'Согласовали макет.',
        tasks: [{ line: number, title: 'Прислать макет', owner: 'Аня', deadline: 'завтра' }],
      }),
      done: true,
      done_reason: 'stop',
    });
  };
  const result = await request(app.getHttpServer())
    .post(route)
    .set('X-Meeting-Mode', 'ollama')
    .send({ text: longText })
    .expect(200);
  assert.ok(selections > 1);
  assert.equal(finals, 1);
  assert.deepEqual(result.body.tasks, [
    {
      title: 'Прислать макет',
      owner: 'Аня',
      deadline: 'завтра',
      source: 'Аня: Поправка, пришлю макет завтра.',
    },
  ]);
});

test('Ошибка части длинной встречи не выдаёт пользователю незавершённый результат', async () => {
  const { LOCAL_PART_LENGTH } = await import('../shared/meeting');
  const longText = 'Содержание встречи. '.repeat(LOCAL_PART_LENGTH / 10);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ response: '{"lines":[999999]}', done: true, done_reason: 'stop' });
  };
  await request(app.getHttpServer())
    .post(route)
    .set('X-Meeting-Mode', 'ollama')
    .send({ text: longText })
    .expect(502);
  assert.equal(calls, 1);
});
