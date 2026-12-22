import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { localTimeoutMs, LOCAL_PART_LENGTH, type MeetingNotes } from '../../shared/meeting';
import { parseNotes, resultSchema } from './meeting-result';
import type { MeetingService } from './meeting.service';
import { LOCAL_INSTRUCTIONS } from './prompt';

import {
  buildContext,
  splitTranscript,
  stripTimecodes,
  parseSelection,
  partFormat,
  partInstructions,
  finalFormat,
  finalInstructions,
  parseSelectedNotes,
} from './meeting-parts';

const contextSize = 16_384;
const format = z.toJSONSchema(resultSchema);

@Injectable()
export class OllamaService implements MeetingService {
  readonly mode = 'ollama';

  private readonly pending = new Map<string, Promise<MeetingNotes>>();

  summarize(text: string): Promise<MeetingNotes> {
    // При повторе из другой вкладки не ставим тот же текст в очередь второй раз.
    const running = this.pending.get(text);
    if (running) return running;
    const job = this.generate(text).finally(() => this.pending.delete(text));
    this.pending.set(text, job);
    return job;
  }

  private async generate(text: string): Promise<MeetingNotes> {
    const transcript = stripTimecodes(text.replaceAll('｜', '|'));
    const signal = AbortSignal.timeout(localTimeoutMs(text));
    if (transcript.length <= LOCAL_PART_LENGTH) {
      return this.finalNotes(transcript, transcript, LOCAL_INSTRUCTIONS, signal, 2048);
    }

    // Отбираем исходные реплики по частям, но поручения формирует
    // один финальный запрос: он видит переносы и отмены хронологически.
    const parts = splitTranscript(transcript);
    const selections: number[][] = [];
    for (const lines of parts) {
      const numbered = lines.map((line, index) => index + 1 + ' ' + line).join('\n');
      const content = await this.request(numbered, partInstructions, partFormat, signal, 512);
      try {
        selections.push(parseSelection(content, lines.length));
      } catch {
        throw new BadGatewayException('Не удалось разобрать часть встречи. Повторите запрос.');
      }
    }
    let context: string[];
    try {
      context = buildContext(parts, selections);
    } catch {
      throw new BadRequestException(
        'Расшифровка слишком объёмная для локальной модели. Разделите встречу.',
      );
    }
    const numbered = context.map((line, index) => index + 1 + ' ' + line).join('\n');
    const content = await this.request(numbered, finalInstructions, finalFormat, signal, 3072);
    try {
      return parseSelectedNotes(content, context);
    } catch {
      throw new BadGatewayException(
        'Не удалось сверить итог встречи с исходными репликами. Повторите запрос.',
      );
    }
  }

  private async finalNotes(
    context: string,
    transcript: string,
    instructions: string,
    overall: AbortSignal,
    maxTokens: number,
  ): Promise<MeetingNotes> {
    const content = await this.request(context, instructions, format, overall, maxTokens);
    try {
      return parseNotes(content, transcript);
    } catch {
      throw new BadGatewayException(
        'Не удалось сверить ответ Ollama с расшифровкой. Повторите запрос или сократите текст.',
      );
    }
  }

  private async request(
    transcript: string,
    instructions: string,
    schema: object,
    overall: AbortSignal,
    maxTokens: number,
  ): Promise<string> {
    const signal = AbortSignal.any([
      overall,
      AbortSignal.timeout(maxTokens > 2048 ? 300_000 : 180_000),
    ]);
    // Шаблон DeepSeek R1 без блока рассуждений: модель отвечает сразу JSON.
    const prompt =
      instructions + '<｜User｜>' + transcript + '<｜Assistant｜><think>\n\n</think>\n\n';
    let response: Response;
    try {
      response = await fetch('http://127.0.0.1:11434/api/generate', {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'deepseek-r1:8b',
          prompt,
          raw: true,
          stream: false,
          think: false,
          format: schema,
          options: { temperature: 0, num_ctx: contextSize, num_predict: maxTokens },
        }),
      });
    } catch {
      if (signal.aborted)
        throw new GatewayTimeoutException(
          'Ollama отвечает слишком долго. Сократите текст и повторите запрос.',
        );
      throw new ServiceUnavailableException(
        'Не удаётся подключиться к Ollama. Запустите её на компьютере и повторите запрос.',
      );
    }
    if (response.status === 404)
      throw new ServiceUnavailableException(
        'В Ollama не найдена модель deepseek-r1:8b. Скачайте её и повторите запрос.',
      );
    if (!response.ok)
      throw new ServiceUnavailableException(
        'Ollama не смогла обработать текст. Попробуйте ещё раз.',
      );
    const payload = await response.json().catch(() => null);
    if (payload?.done_reason === 'length' || payload?.prompt_eval_count >= contextSize - 1) {
      throw new BadRequestException(
        'Расшифровка или ответ слишком длинные для локальной модели. Разделите встречу на части.',
      );
    }
    try {
      if (!payload?.done || payload.done_reason !== 'stop') throw new Error('Неполный ответ');
      if (typeof payload.response !== 'string') throw new Error('Нет текста ответа');
      return payload.response;
    } catch {
      throw new BadGatewayException(
        'Не удалось сверить ответ Ollama с расшифровкой. Повторите запрос или сократите текст.',
      );
    }
  }
}
