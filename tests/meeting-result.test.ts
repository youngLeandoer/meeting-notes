import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNotes } from '../server/meeting/meeting-result';

const summary = 'Обсудили отчёт.';
const evidence = 'Аналитик проверит отчёт завтра.';
const task = { title: 'Проверить отчёт', owner: 'Аналитик', deadline: 'завтра', evidence };

test('Отбрасываем пустые резюме и задачи, неверные типы и неподтверждённые цитаты', () => {
  for (const response of [
    {},
    { summary: ' ', tasks: [] },
    { summary, tasks: null },
    { summary, tasks: [{ ...task, title: ' ' }] },
    { summary, tasks: [{ ...task, owner: 123 }] },
    { summary, tasks: [{ ...task, evidence: 'Такой фразы нет' }] },
  ]) {
    assert.throws(() => parseNotes(JSON.stringify(response), evidence));
  }
});

test('Пробелы и регистр в цитате не мешают проверить исполнителя и срок', () => {
  const notes = parseNotes(
    JSON.stringify({ summary, tasks: [task] }),
    'аналитик  проверит\nотчёт завтра.',
  );
  assert.deepEqual(notes.tasks, [
    { title: task.title, owner: task.owner, deadline: task.deadline },
  ]);
});

test('Часть слова не является подтверждением срока', () => {
  const text = 'Аналитик проверит майский отчёт.';
  const notes = parseNotes(
    JSON.stringify({ summary, tasks: [{ ...task, evidence: text, deadline: 'май' }] }),
    text,
  );
  assert.equal(notes.tasks[0].deadline, null);
});

test('Отличие точки от запятой допустимо только в конце цитаты', () => {
  const text = 'Аналитик проверит отчёт завтра, дизайнер подготовит макет.';
  const notes = parseNotes(JSON.stringify({ summary, tasks: [task] }), text);
  assert.equal(notes.tasks[0].deadline, task.deadline);
  for (const quote of ['...', 'Аналитик обновит отчёт завтра.']) {
    assert.throws(() =>
      parseNotes(JSON.stringify({ summary, tasks: [{ ...task, evidence: quote }] }), text),
    );
  }
});

test('Срок одного исполнителя не дублируется у второго в общей цитате', () => {
  const text = 'Маркетолог подготовит презентацию к четвергу, а редактор напишет анонс.';
  const first = {
    title: 'Подготовить презентацию',
    owner: 'Маркетолог',
    deadline: 'к четвергу',
    evidence: text,
  };
  const second = { ...first, title: 'Написать анонс', owner: 'Редактор' };
  const notes = parseNotes(JSON.stringify({ summary, tasks: [first, second] }), text);
  assert.deepEqual(
    notes.tasks.map((item) => item.deadline),
    ['к четвергу', null],
  );
});
