import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { InviteModule } from '../businesses/invite.module';

@Module({
  imports: [AuthModule, InviteModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
