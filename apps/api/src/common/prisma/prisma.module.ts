import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      // Built by hand rather than by the injector so the client that is handed
      // out is the one carrying the connection retry (see withConnectionRetry).
      useFactory: (): PrismaService => new PrismaService().withConnectionRetry(),
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
