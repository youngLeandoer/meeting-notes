import { test, expect } from '@playwright/test';
import { EXAMPLE, MAX_LENGTH } from '../shared/meeting';

const endpoint = '**/api/meetings/summarize';
const summary = 'Команда обсудила результаты квартала.';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('Пустой текст, пробелы и слишком длинный текст не уходят на сервер', async ({ page }) => {
  let calls = 0;
  await page.route(endpoint, (route) => {
    calls++;
    return route.abort();
  });
  const field = page.getByRole('textbox', { name: 'Текст встречи' });
  for (const [text, message] of [
    ['', 'Введите'],
    ['   \n\t  ', 'Введите'],
    ['а'.repeat(MAX_LENGTH + 1), 'Сократите'],
  ]) {
    await field.fill(text);
    await page.getByRole('button', { name: 'Подвести итоги' }).click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(field).toBeFocused();
  }
  expect(calls).toBe(0);
});

test('Ошибка, повтор, индикатор загрузки, защита от дубля и встреча без задач', async ({
  page,
}) => {
  const text = 'Обсудили результаты квартала.';
  let calls = 0;
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(endpoint, async (route) => {
    calls++;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ text });
    if (calls === 1)
      return route.fulfill({ status: 503, json: { message: 'Модель занята. Попробуйте позже.' } });
    await hold;
    return route.fulfill({ json: { summary, tasks: [] } });
  });
  const input = page.getByRole('textbox');
  await input.fill('  ' + text + '  ');
  await input.press('Control+Enter');
  await expect(page.getByRole('alert')).toContainText('Модель занята');
  await expect(input).toHaveValue('  ' + text + '  ');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('status')).toContainText('Разбираем встречу');
  await expect(page.getByRole('button', { name: 'Подводим итоги' })).toBeDisabled();
  await expect(input).not.toBeEditable();
  await input.press('Control+Enter');
  release();
  await expect(page.getByText('На встрече задачи не обсуждали.')).toBeVisible();
  expect(calls).toBe(2);
  await expect(page.getByText(summary)).toBeVisible();
  await input.fill('Другая встреча');
  await expect(page.getByText(summary)).toHaveCount(0);
});

test('Пример, задачи с разным набором полей, копирование и очистка', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read']);
  const data = {
    summary: 'Выпуск в пятницу.',
    tasks: [
      { title: 'Подготовить макет', owner: 'Дизайнер', deadline: null },
      { title: 'Проверить форму', owner: 'Тестировщик', deadline: 'до четверга' },
      { title: 'Обновить инструкцию', owner: null, deadline: null },
    ],
  };
  await page.route(endpoint, (route) => route.fulfill({ json: data }));
  await page.getByText('Вставить пример', { exact: true }).click();
  expect(await page.getByRole('textbox').evaluate((el) => el.scrollTop)).toBe(0);
  await expect(page.getByRole('textbox')).toHaveValue(EXAMPLE);
  await page.getByRole('button', { name: 'Подвести итоги' }).click();
  const tasks = page.getByRole('listitem');
  await expect(tasks).toHaveCount(3);
  await expect(tasks.first()).toContainText('Дизайнер');
  await expect(tasks.nth(1)).toContainText('до четверга');
  await expect(tasks.last()).toHaveText('3Обновить инструкцию');
  await expect(page.getByRole('list')).not.toContainText('пятницу');
  await page.getByRole('button', { name: 'Скопировать' }).click();
  await expect(page.getByText('Скопировано')).toBeVisible();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toContain('Тестировщик — Проверить форму (до четверга)');
  expect(clipboard).not.toContain('null');
  await page.getByText('Очистить').click();
  await expect(page.getByRole('textbox')).toHaveValue('');
  await expect(page.getByText('Здесь появятся итоги')).toBeVisible();
  await page.getByText('Из буфера').click();
  await expect(page.getByRole('textbox')).toHaveValue(clipboard);
});

test('Настоящий сервер без ключа сохраняет ввод и показывает действие для повтора', async ({
  page,
}) => {
  await page.getByRole('textbox').fill(EXAMPLE);
  await page.getByRole('button', { name: 'Подвести итоги' }).click();
  await expect(page.getByRole('alert')).toContainText('ключ DeepSeek');
  await expect(page.getByRole('textbox')).toHaveValue(EXAMPLE);
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeEnabled();
});

test('Узкий экран, длинные значения и справка с клавиатуры', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.getByRole('button', { name: 'Как это работает' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const long = 'лан'.repeat(250);
  await page.route(endpoint, (route) =>
    route.fulfill({
      json: { summary: long, tasks: [{ title: long, owner: long, deadline: null }] },
    }),
  );
  await page.getByRole('textbox').fill(long);
  await page.getByRole('button', { name: 'Подвести итоги' }).click();
  await expect(page.getByText('Резюме встречи')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('При потере сети форма выходит из загрузки и сохраняет текст', async ({ context, page }) => {
  await page.getByRole('textbox').fill(EXAMPLE);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Подвести итоги' }).click();
  await expect(page.getByRole('alert')).toContainText('Проверьте подключение');
  await expect(page.getByRole('textbox')).toHaveValue(EXAMPLE);
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeEnabled();
});

test('Длинная локальная встреча показывает источник задачи по запросу', async ({ page }) => {
  await page.route('**/api/meetings/mode', (route) => route.fulfill({ json: { mode: 'ollama' } }));
  await page.reload();
  const source = 'Аня: Поправка, пришлю макет завтра.';
  await page.route(endpoint, (route) =>
    route.fulfill({
      json: {
        summary: 'Согласовали подготовку макета.',
        tasks: [{ title: 'Прислать макет', owner: 'Аня', deadline: 'завтра', source }],
      },
    }),
  );
  await page.getByRole('textbox').fill('Обсуждение встречи. '.repeat(250) + '\n' + source);
  await page.getByRole('button', { name: 'Подвести итоги' }).click();
  await expect(page.getByText('Локальная модель может ошибаться.', { exact: false })).toBeVisible();
  await expect(page.getByText(source, { exact: true })).not.toBeVisible();
  await page.getByText('Исходная реплика', { exact: true }).click();
  await expect(page.getByText(source, { exact: true })).toBeVisible();
});

test('Бесплатный исследовательский режим требует подтверждение данных перед отправкой', async ({
  page,
}) => {
  await page.route('**/api/meetings/mode', (route) =>
    route.fulfill({ json: { mode: 'freeinference' } }),
  );
  let calls = 0;
  await page.route(endpoint, (route) => {
    calls++;
    expect(route.request().headers()['x-demo-data-confirmed']).toBe('true');
    return route.fulfill({ json: { summary, tasks: [] } });
  });
  await page.reload();
  await page.getByRole('textbox').fill('Вымышленная тестовая встреча.');
  const button = page.getByRole('button', { name: 'Подвести итоги' });
  await expect(button).toBeDisabled();
  await page.getByRole('checkbox').check();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByText(summary)).toBeVisible();
  expect(calls).toBe(1);
  await page.getByRole('textbox').fill('Другой текст.');
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await expect(button).toBeDisabled();
});
