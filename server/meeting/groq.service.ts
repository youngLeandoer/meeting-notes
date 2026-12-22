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

const nullableText = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const responseSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          owner: nullableText,
          deadline: nullableText,
          evidence: { type: 'string' },
        },
        required: ['title', 'owner', 'deadline', 'evidence'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'tasks'],
  additionalProperties: false,
};

@Injectable()
export class GroqService implements MeetingService {
  readonly mode = 'groq';

  async summarize(text: string): Promise<MeetingNotes> {
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key) throw new ServiceUnavailableException('На сервере не настроен ключ Groq.');

    const signal = AbortSignal.timeout(100_000);
    let response: Response;
    try {
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai/gpt-oss-120b',
          reasoning_effort: 'low',
          include_reasoning: false,
          max_completion_tokens: 2500,
          stream: false,
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'meeting_notes', strict: true, schema: responseSchema },
          },
          messages: [
            { role: 'system', content: INSTRUCTIONS },
            { role: 'user', content: text },
          ],
        }),
      });
    } catch {
      if (signal.aborted)
        throw new GatewayTimeoutException('Ответ занял слишком много времени. Повторите запрос.');
      throw new BadGatewayException('Нет связи с Groq. Попробуйте ещё раз.');
    }

    if (response.status === 413)
      throw new BadRequestException(
        'Расшифровка слишком большая для бесплатного лимита Groq. Разделите встречу на части.',
      );
    if (!response.ok) {
      throw new ServiceUnavailableException(
        response.status === 429
          ? 'Достигнут лимит Groq. Подождите минуту или сократите расшифровку.'
          : response.status === 401 || response.status === 403
            ? 'Ключ Groq не принят или не имеет доступа к модели. Обратитесь к владельцу приложения.'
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
        'Не удалось сверить ответ модели с расшифровкой. Повторите запрос или сократите текст.',
      );
    }
  }
}
