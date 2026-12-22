import type { MeetingNotes } from '../../shared/meeting';
import { INSTRUCTIONS } from './prompt';
import { parseNotes } from './meeting-result';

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
          stream: false,
          messages: [
            { role: 'system', content: INSTRUCTIONS },
            { role: 'user', content: text },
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
    if (choice.finish_reason !== 'stop') throw new Error('Неполный ответ');
    return parseNotes(choice.message.content, text);
  } catch {
    if (signal.aborted)
      throw new CloudflareError(504, 'Ответ занял слишком много времени. Повторите запрос.');
    throw new CloudflareError(
      502,
      'Не удалось сверить ответ модели с расшифровкой. Повторите запрос или сократите текст.',
    );
  }
}
