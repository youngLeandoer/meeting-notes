import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Mode } from '../shared/meeting';
import { MeetingController } from './meeting/meeting.controller';
import { MeetingService } from './meeting/meeting.service';
import { DeepSeekService, FreeInferenceService } from './meeting/deepseek.service';
import { CloudflareService } from './meeting/cloudflare.service';
import { GroqService } from './meeting/groq.service';
import { DemoService } from './meeting/demo.service';
import { OllamaService } from './meeting/ollama.service';

const services = {
  deepseek: DeepSeekService,
  freeinference: FreeInferenceService,
  groq: GroqService,
  cloudflare: CloudflareService,
  demo: DemoService,
  ollama: OllamaService,
};

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
  controllers: [MeetingController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {
  static forMode(mode: Mode): DynamicModule {
    return {
      module: AppModule,
      providers: [{ provide: MeetingService, useClass: services[mode] }],
    };
  }
}
