import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';

@Module({
  imports: [AuditModule],
  controllers: [AdsController],
  providers: [AdsService],
})
export class AdsModule {}
