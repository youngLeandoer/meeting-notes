import type { MeetingService } from './meeting.service';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { INSTRUCTIONS } from './prompt';
import { parseNotes } from './meeting-result';
import type { MeetingNotes } from '../../shared/meeting';

@Injectable()
export class DeepSeekService implements MeetingService {
  readonly mode: 'deepseek' | 'freeinference' = 'deepseek';
  async summarize(text: string): Promise<MeetingNotes> {
    const free = this.mode === 'freeinference';
    const key = (free ? process.env.FREEINFERENCE_API_KEY : process.env.DEEPSEEK_API_KEY)?.trim();
    if (!key)
      throw new ServiceUnavailableException(
        'На сервере не настроен ключ ' + (free ? 'FreeInference' : 'DeepSeek') + '.',
      );

    const signal = AbortSignal.timeout(100_000);
    let response: Response;
    try {
      response = await fetch(
        free
          ? 'https://freeinference.org/v1/chat/completions'
          : 'https://api.deepseek.com/chat/completions',
        {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: {
            Authorization: 'Bearer ' + key,
            'Content-Type': 'application/json',
            ...(free ? { 'X-Reasoning-Passthrough': 'false' } : {}),
          },
          body: JSON.stringify({
            model: free ? 'deepseek-v4-flash' : 'deepseek-v4-pro',
            thinking: { type: 'disabled' },
            response_format: { type: 'json_object' },
            max_tokens: 4096,
            temperature: 0,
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
      throw new BadGatewayException('Нет связи с моделью. Попробуйте ещё раз.');
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        response.status === 429
          ? free
            ? 'Бесплатный сервис перегружен или исчерпан дневной лимит. Повторите позже.'
            : 'Модель перегружена. Попробуйте через минуту.'
          : response.status === 402
            ? free
              ? 'Бесплатный лимит недоступен. Повторите позже.'
              : 'Недостаточно средств на балансе DeepSeek. Обратитесь к владельцу приложения.'
            : 'Сервис обработки сейчас недоступен. Попробуйте позже.',
      );
    }
    try {
      const payload = await response.json();
      const choice = payload.choices[0];
      if (choice.finish_reason !== 'stop') throw new Error('Неполный ответ');
      return parseNotes(choice.message.content, text);
    } catch {
      if (signal.aborted)
        throw new GatewayTimeoutException('Ответ занял слишком много времени. Повторите запрос.');
      throw new BadGatewayException(
        'Не удалось разобрать ответ модели. Повторите запрос или сократите текст.',
      );
    }
  }
}

@Injectable()
export class FreeInferenceService extends DeepSeekService {
  override readonly mode = 'freeinference';
}
