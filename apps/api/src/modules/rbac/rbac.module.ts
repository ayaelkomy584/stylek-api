import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { RbacController } from './rbac.controller';
import { RbacService } from './rbac.service';

@Global()
@Module({
  controllers: [RbacController],
  providers: [AccessService, RbacService],
  exports: [AccessService, RbacService],
})
export class RbacModule {}
