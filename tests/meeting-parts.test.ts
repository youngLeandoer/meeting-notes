import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  splitTranscript,
  parseSelection,
  buildContext,
  parseSelectedNotes,
} from '../server/meeting/meeting-parts';
import { LOCAL_PART_LENGTH, MAX_LENGTH, localTimeoutMs } from '../shared/meeting';

test('Длинная встреча делится по репликам. Оставляем всё содержание и порядок', () => {
  const lines = Array.from(
    { length: 130 },
    (_, i) => 'Участник ' + i + ': ' + 'текст встречи '.repeat(8).trim(),
  );
  const raw = lines.map((line) => '[12:34] ' + line).join('\n\n');
  const chunks = splitTranscript(raw);
  assert.ok(chunks.length > 1);
  assert.deepEqual(chunks.flat(), lines);
  assert.ok(chunks.every((part) => part.length && part.join('\n').length <= LOCAL_PART_LENGTH));
  assert.ok(localTimeoutMs(raw) > localTimeoutMs(lines[0]));
});

test('Сплошной текст до верхней границы не отбрасывается и не зависает', () => {
  for (const src of [
    'а'.repeat(MAX_LENGTH),
    'Много слов. '.repeat(2500).trim(),
    'текст '.repeat(5000).trim(),
  ]) {
    const chunks = splitTranscript(src);
    assert.ok(chunks.every((part) => part.length && part.join('\n').length <= LOCAL_PART_LENGTH));
    assert.equal(chunks.flat().join('').replace(/\s/g, ''), src.replace(/\s/g, ''));
  }
});

test('Выбор реплик сортируется, удаляет дубли и отклоняет несуществующие номера', () => {
  assert.deepEqual(parseSelection('{"lines":[3,1,3]}', 3), [0, 2]);
  assert.throws(() => parseSelection('{"lines":[4]}', 3));
  assert.throws(() => parseSelection('{"lines":[0]}', 3));
});

test('Финальный контекст сохраняет точные исходные реплики на границе частей', () => {
  const parts = [
    ['Вступление', 'Аня: К пятнице сделаю макет.'],
    ['Аня: Поправка, пришлю завтра.', 'Итог'],
  ];
  assert.deepEqual(buildContext(parts, [[1], [0]]), parts.flat());
  assert.throws(() => buildContext(parts, [[1]]));
});

test('Срок сверяется по исходной реплике, без переноса с чужой задачи', () => {
  const lines = ['Аналитик: Я проверю отчёт. Пришлю завтра.', 'Дизайнер: Я обновлю макет.'];
  const tasks = [
    { line: 1, owner: 'Аналитик', deadline: 'завтра', title: 'Проверить отчёт' },
    { line: 2, owner: 'Дизайнер', deadline: 'завтра', title: 'Обновить макет' },
  ];
  const parsed = parseSelectedNotes(JSON.stringify({ summary: 'Планы', tasks }), lines);
  assert.deepEqual(parsed.tasks, [
    { owner: 'Аналитик', deadline: 'завтра', title: 'Проверить отчёт', source: lines[0] },
    { owner: 'Дизайнер', deadline: null, title: 'Обновить макет', source: lines[1] },
  ]);
  assert.throws(() =>
    parseSelectedNotes(
      JSON.stringify({ summary: 'Планы', tasks: [{ ...tasks[0], line: 3 }] }),
      lines,
    ),
  );
});

test('Повтор одного поручения оставляет последний подтверждённый срок по порядку реплик', () => {
  const lines = ['Аня: Макет в пятницу.', 'Аня: Макет завтра.'];
  const tasks = [
    { line: 2, title: 'Подготовить макет', owner: 'Аня', deadline: 'завтра' },
    { line: 1, title: 'Подготовить макет', owner: 'Аня', deadline: 'в пятницу' },
  ];
  assert.deepEqual(parseSelectedNotes(JSON.stringify({ summary: 'Планы', tasks }), lines).tasks, [
    { title: 'Подготовить макет', owner: 'Аня', deadline: 'завтра', source: lines[1] },
  ]);
});
