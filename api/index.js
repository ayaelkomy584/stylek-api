// Vercel serverless entry point for the STYLEK API.
// The Nest app is pre-compiled by `nest build` (tsc), so decorator metadata is intact;
// this file only boots it once per warm container and hands requests to Express.
const express = require('express');
const { NestFactory } = require('@nestjs/core');
const { ExpressAdapter } = require('@nestjs/platform-express');
const { ValidationPipe } = require('@nestjs/common');
const { AppModule } = require('../apps/api/dist/app.module');
const { applyRawBodyParsers } = require('../apps/api/dist/common/http/body-parsers');
const { AllExceptionsFilter } = require('../apps/api/dist/common/filters/all-exceptions.filter');

const server = express();
let booting;

async function createApp() {
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
    logger: ['error', 'warn'],
  });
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
  if (origins.includes('*') || origins.length === 0) {
    app.enableCors({ origin: true, credentials: true });
  } else {
    app.enableCors({ origin: origins, credentials: true });
  }

  await app.init();
  return server;
}

module.exports = async (req, res) => {
  if (!booting) booting = createApp();
  const app = await booting;
  if (req.url.startsWith('/api/index')) req.url = req.url.replace('/api/index', '/api');
  return app(req, res);
};
