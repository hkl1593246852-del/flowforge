import 'dotenv/config';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadConfig } from './config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: true, credentials: true });
  const config = loadConfig();
  await app.listen(config.port);
  Logger.log(
    `API listening on http://localhost:${config.port}/api (auth=${config.authMode}, store=${config.storeMode})`,
    'Bootstrap',
  );
}

void bootstrap();
