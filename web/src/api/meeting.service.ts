import axios from 'axios';
import { localTimeoutMs, type MeetingNotes, type Mode } from '../../../shared/meeting';

export async function getMode(): Promise<Mode> {
  const { data } = await axios.get('/api/meetings/mode', { timeout: 5000 });
  if (!['ollama', 'deepseek', 'freeinference', 'groq', 'cloudflare', 'demo'].includes(data?.mode))
    throw new Error('Неизвестный режим');
  return data.mode;
}

export async function summarize(text: string, mode: Mode, confirmed = false) {
  try {
    const { data } = await axios.post<MeetingNotes>(
      '/api/meetings/summarize',
      { text },
      {
        timeout: mode === 'ollama' ? localTimeoutMs(text) + 10_000 : 110_000,
        headers: {
          'X-Meeting-Mode': mode,
          ...(mode === 'freeinference' && confirmed ? { 'X-Demo-Data-Confirmed': 'true' } : {}),
        },
      },
    );
    if (typeof data?.summary !== 'string' || !Array.isArray(data?.tasks)) {
      throw new Error('Проверьте подключение к серверу и повторите запрос.');
    }
    return data;
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error;
    if (error.response?.status === 429)
      throw new Error('Слишком много запросов. Попробуйте через минуту.');
    if (error.code === 'ECONNABORTED')
      throw new Error('Сервер долго не отвечает. Повторите запрос.');
    const message = error.response?.data?.message;
    throw new Error(
      typeof message === 'string' && /[а-яё]/i.test(message)
        ? message
        : 'Не удалось связаться с сервером. Проверьте подключение и повторите запрос.',
    );
  }
}
