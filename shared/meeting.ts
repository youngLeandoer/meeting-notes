export type Mode = 'ollama' | 'deepseek' | 'freeinference' | 'groq' | 'cloudflare' | 'demo';

export const MAX_LENGTH = 30_000;
// Короткие встречи не требуют дополнительного промпта; большие могут не
// поместиться в контекст модели с запасом на ответ.
export const LOCAL_PART_LENGTH = 4000;
export const LOCAL_FULL_LENGTH = 20_000;

export function localTimeoutMs(text: string) {
  if (text.length > LOCAL_FULL_LENGTH) return 720_000;
  return text.length > LOCAL_PART_LENGTH ? 480_000 : 180_000;
}

export interface Task {
  title: string;
  owner: string | null;
  deadline: string | null;
  source?: string;
}

export interface MeetingNotes {
  summary: string;
  tasks: Task[];
}

export const EXAMPLE = `Руководитель: В пятницу выпускаем первую версию приложения. Пока оставляем только регистрацию по почте.

Дизайнер: Я подготовлю макет формы регистрации.

Тестировщик: Проверю форму на телефоне до четверга.

Руководитель: Ещё нужно обновить инструкцию для пользователей.`;
