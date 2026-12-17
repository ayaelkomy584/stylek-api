import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { applyRawBodyParsers } from '../src/common/http/body-parsers';
import { PrismaService } from '../src/common/prisma/prisma.service';

export type Fixtures = {
  app: INestApplication;
  prisma: PrismaService;
  tokenFor: (email: string) => Promise<string>;
  ids: {
    businessA: string;
    businessB: string;
    branchA1: string;
    branchA2: string;
    branchB1: string;
  };
};

export async function bootApp(): Promise<Fixtures> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  // Same prefix and the same one exclusion as main.ts: the branch page lives at
  // /b/<id> outside the api prefix because that is the address a printed code
  // points at. A test app that mounts it under /api proves nothing about it.
  app.setGlobalPrefix('api', { exclude: [{ path: 'b/:branchId', method: RequestMethod.GET }] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  applyRawBodyParsers(app);
  await app.init();

  const prisma = app.get(PrismaService);

  const businessA = await prisma.business.findFirstOrThrow({ where: { nameAr: { contains: 'النخيل' } } });
  const businessB = await prisma.business.findFirstOrThrow({ where: { nameAr: { contains: 'الياسمين' } } });
  const branchA1 = await prisma.branch.findFirstOrThrow({ where: { businessId: businessA.id, nameAr: { contains: 'الميدان' } } });
  const branchA2 = await prisma.branch.findFirstOrThrow({ where: { businessId: businessA.id, nameAr: { contains: 'السوق' } } });
  const branchB1 = await prisma.branch.findFirstOrThrow({ where: { businessId: businessB.id, nameAr: { contains: 'المحطة' } } });

  const tokenFor = async (email: string): Promise<string> => {
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    const res = await request(app.getHttpServer())
      .post('/api/auth/dev-token')
      .send({ userId: user.id })
      .expect(201);
    return res.body.accessToken as string;
  };

  return {
    app,
    prisma,
    tokenFor,
    ids: { businessA: businessA.id, businessB: businessB.id, branchA1: branchA1.id, branchA2: branchA2.id, branchB1: branchB1.id },
  };
}
