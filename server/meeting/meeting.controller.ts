import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { MeetingDto } from './meeting.dto';
import { MeetingService } from './meeting.service';

@Controller('api/meetings')
export class MeetingController {
  constructor(private readonly service: MeetingService) {}

  @Get('mode')
  @SkipThrottle()
  @Header('Cache-Control', 'no-store')
  getMode() {
    return { mode: this.service.mode };
  }

  @Post('summarize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  summarize(
    @Body() dto: MeetingDto,
    @Headers('x-meeting-mode') expectedMode?: string,
    @Headers('x-demo-data-confirmed') confirmed?: string,
  ) {
    // Открытая вкладка могла пережить перезапуск сервера с другим провайдером.
    if (expectedMode && expectedMode !== this.service.mode) {
      throw new ConflictException(
        'Режим обработки изменился. Скопируйте текст и обновите страницу.',
      );
    }
    if (this.service.mode === 'freeinference' && confirmed !== 'true') {
      throw new BadRequestException(
        'Подтвердите, что текст вымышленный или обезличенный и не содержит конфиденциальных данных.',
      );
    }
    return this.service.summarize(dto.text.trim());
  }
}
