import 'reflect-metadata';
import type { Mode } from '../shared/meeting';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { demoAccess } from './demo-access';

export async function createApp(mode: Mode = 'deepseek', accessToken?: string) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forMode(mode), {
    logger: ['warn', 'error'],
  });
  app
    .getHttpAdapter()
    .get(
      '/healthz',
      (_req: unknown, res: { status: (code: number) => { send: (text: string) => unknown } }) =>
        res.status(200).send('ok'),
    );
  if (accessToken) app.use(demoAccess(accessToken));
  app.useBodyParser('json', { limit: '256kb' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: () => new BadRequestException('Проверьте текст встречи и его длину.'),
    }),
  );
  return app;
}
