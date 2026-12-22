import {
  BadRequestException,
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { MeetingService } from './meeting.service';
import type { MeetingNotes } from '../../shared/meeting';
import { INSTRUCTIONS } from './prompt';
import { parseNotes } from './meeting-result';

@Injectable()
export class CloudflareService implements MeetingService {
  readonly mode = 'cloudflare';

  async summarize(text: string): Promise<MeetingNotes> {
    const key = process.env.CLOUDFLARE_API_TOKEN?.trim();
    const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (!key || !account || !/^[a-f0-9]{32}$/i.test(account))
      throw new ServiceUnavailableException('На сервере не настроен доступ к Cloudflare.');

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
        throw new GatewayTimeoutException('Ответ занял слишком много времени. Повторите запрос.');
      throw new BadGatewayException('Нет связи с Cloudflare. Попробуйте ещё раз.');
    }

    if (response.status === 413)
      throw new BadRequestException('Расшифровка слишком большая. Разделите встречу на части.');
    if (!response.ok)
      throw new ServiceUnavailableException(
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
        throw new GatewayTimeoutException('Ответ занял слишком много времени. Повторите запрос.');
      throw new BadGatewayException(
        'Не удалось сверить ответ модели с расшифровкой. Повторите запрос или сократите текст.',
      );
    }
  }
}
