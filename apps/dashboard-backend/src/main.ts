/**
 * This is not a production server yet!
 * This is only a minimal backend to get started.
 */

import { createValidationPipe } from '@/auth/errors';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app/app.module';
import { useQuizBodyLimit } from './app/quizzes/quiz-body-limit';
import { createOpenApiDocument, writeOpenApiDocument } from './openapi';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false, // Required for better-auth to handle raw request body
  });

  // Enable CORS - use CORS_ORIGINS env in production, localhost in development
  const corsOrigins = process.env['CORS_ORIGINS']
    ? process.env['CORS_ORIGINS'].split(',').map((o) => o.trim())
    : ['http://localhost:4200', 'http://localhost:4201'];
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Accept-Language'],
  });

  app.useGlobalPipes(createValidationPipe());
  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);
  useQuizBodyLimit(app, `/${globalPrefix}/v1/quizzes`);

  const document = createOpenApiDocument(app);

  // `nx run <app>:openapi` sets OPENAPI_EXPORT: write the spec and exit before
  // the app initialises, so no database or port is needed.
  if (process.env['OPENAPI_EXPORT'] === 'true') {
    Logger.log(`📄 Wrote ${writeOpenApiDocument(document)}`);
    await app.close();
    process.exit(0);
  }

  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'openapi.json',
    useGlobalPrefix: true,
  });

  // API_PORT wins over PORT: the Angular dev server also honours PORT, so a stack that runs both
  // (e.g. the e2e stack) sets API_PORT for the API. Hosts like Railway keep using PORT.
  const port = process.env.API_PORT || process.env.PORT || 3000;
  await app.listen(port);
  Logger.log(`🚀 Application is running on: http://localhost:${port}/${globalPrefix}`);
  Logger.log(`📘 Swagger UI: http://localhost:${port}/${globalPrefix}/docs`);
  Logger.log(`📄 OpenAPI JSON: http://localhost:${port}/${globalPrefix}/openapi.json`);
}

bootstrap();
