import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { applyRawBodyParsers } from './common/http/body-parsers';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  applyRawBodyParsers(app);

  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.includes('*')) {
    // Explicit opt-in to accept any origin (the mobile app calls from many places).
    app.enableCors({ origin: true, credentials: true });
  } else if (origins.length > 0) {
    app.enableCors({ origin: origins, credentials: true });
  }

  const config = new DocumentBuilder()
    .setTitle('STYLEK API')
    .setDescription('Phase 1 API: identity, roles and permissions, businesses, branches, catalog, audit.')
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs-json' });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`STYLEK API listening on http://localhost:${port}/api  docs: http://localhost:${port}/docs`);
}

void bootstrap();
