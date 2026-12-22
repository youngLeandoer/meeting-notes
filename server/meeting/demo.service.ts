import type { MeetingService } from './meeting.service';
import { BadRequestException } from '@nestjs/common';
import { EXAMPLE, type MeetingNotes } from '../../shared/meeting';

export class DemoService implements MeetingService {
  readonly mode = 'demo';
  async summarize(text: string): Promise<MeetingNotes> {
    if (text !== EXAMPLE) {
      throw new BadRequestException(
        'В демо доступен только встроенный пример. Для своего текста включите Ollama или API DeepSeek.',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      summary:
        'Команда договорилась выпустить первую версию приложения в пятницу. На старте регистрация будет доступна только по электронной почте.',
      tasks: [
        { title: 'Подготовить макет формы регистрации', owner: 'Дизайнер', deadline: null },
        { title: 'Проверить форму на телефоне', owner: 'Тестировщик', deadline: 'до четверга' },
        { title: 'Обновить инструкцию для пользователей', owner: null, deadline: null },
      ],
    };
  }
}
