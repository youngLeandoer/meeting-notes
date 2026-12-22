import type { MeetingNotes } from '../../shared/meeting';
import { finalInstructions, parseSelectedNotes, splitTranscript } from './meeting-parts';

export class CloudflareError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function cloudflareSummarize(
  text: string,
  token?: string,
  accountId?: string,
): Promise<MeetingNotes> {
  const key = token?.trim();
  const account = accountId?.trim();
  if (!key || !account || !/^[a-f0-9]{32}$/i.test(account))
    throw new CloudflareError(503, 'На сервере не настроен доступ к Cloudflare.');

  const lines = splitTranscript(text).flat();
  const numbered = lines.map((line, index) => index + 1 + ' ' + line).join('\n');
  const signal = AbortSignal.timeout(100_000);
  let response: Response;
  try {
    response = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' + account + '/ai/v1/chat/completions',
      {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: '@cf/openai/gpt-oss-120b',
          max_tokens: 4096,
          reasoning_effort: 'low',
          temperature: 0.1,
          response_format: { type: 'json_object' },
          stream: false,
          messages: [
            {
              role: 'system',
              content:
                finalInstructions +
                '\nВерни только JSON-объект с двумя обязательными полями summary (строка) и tasks (массив). Каждый элемент tasks содержит line (целое число), title (строка), owner и deadline (строка или null). Указывай номер line из расшифровки; не копируй цитаты. Если новых поручений нет, tasks обязательно []. Summary всегда содержит тему и окончательные решения, включая общую согласованную дату выпуска, если она есть. Не заменяй summary перечислением задач. Пример встречи без поручений: «Обсудили результаты прошлого месяца». Ответ: {"summary":"Команда обсудила результаты прошлого месяца.","tasks":[]}.',
            },
            { role: 'user', content: numbered },
          ],
        }),
      },
    );
  } catch {
    if (signal.aborted)
      throw new CloudflareError(504, 'Ответ занял слишком много времени. Повторите запрос.');
    throw new CloudflareError(502, 'Нет связи с Cloudflare. Попробуйте ещё раз.');
  }

  if (response.status === 413)
    throw new CloudflareError(400, 'Расшифровка слишком большая. Разделите встречу на части.');
  if (!response.ok)
    throw new CloudflareError(
      503,
      response.status === 429
        ? 'Достигнут лимит Cloudflare. Повторите позже; дневная квота обновляется в 00:00 UTC.'
        : response.status === 401 || response.status === 403
          ? 'Cloudflare не предоставил доступ к модели. Обратитесь к владельцу приложения.'
          : 'Сервис обработки сейчас недоступен. Попробуйте позже.',
    );

  try {
    const payload = await response.json();
    const choice = payload.choices[0];
    if (choice.finish_reason !== 'stop')
      throw new CloudflareError(
        502,
        'Модель не закончила ответ. Повторите запрос или разделите встречу.',
      );
    const raw = choice.message?.content;
    if (raw === null || raw === undefined || raw === '')
      throw new CloudflareError(502, 'Модель вернула пустой результат. Повторите запрос.');
    const content = (typeof raw === 'string' ? raw : JSON.stringify(raw))
      .trim()
      .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    return parseSelectedNotes(content, lines);
  } catch (error) {
    if (error instanceof CloudflareError) throw error;
    if (signal.aborted)
      throw new CloudflareError(504, 'Ответ занял слишком много времени. Повторите запрос.');
    throw new CloudflareError(
      502,
      'Не удалось сверить ответ модели с расшифровкой. Повторите запрос или сократите текст.',
    );
  }
}
