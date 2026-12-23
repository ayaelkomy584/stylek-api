import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { applyRawBodyParsers } from './common/http/body-parsers';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { contextFromRequest, runWithRequestContext } from './common/http/request-context';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Render terminates TLS and forwards the caller's address; without this the app
  // only ever sees the proxy, and every record would name it instead of a person.
  app.set('trust proxy', 1);
  // The branch page lives at /b/<id>, outside the api prefix: it is what a
  // printed QR opens, and a short path is what keeps the code sparse.
  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'b/:branchId', method: RequestMethod.GET },
      { path: 'b/:branchId/card', method: RequestMethod.GET },
    ],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  // Bind who is calling to the request, so an audit row or a session written
  // later in the same request carries the address without any call site passing it.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers['x-request-id'];
    (req as Request & { requestId?: string }).requestId =
      typeof header === 'string' && header.length <= 100 ? header : randomUUID();
    runWithRequestContext(contextFromRequest(req as never), next);
  });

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
