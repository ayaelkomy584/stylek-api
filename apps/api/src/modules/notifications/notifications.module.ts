import { Global, Module } from '@nestjs/common';
import { ConsoleChannel } from './delivery/console.channel';
import { DeliveryService } from './delivery/delivery.service';
import { EmailChannel } from './delivery/email.channel';
import { SmsChannel } from './delivery/sms.channel';

@Global()
@Module({
  providers: [ConsoleChannel, EmailChannel, SmsChannel, DeliveryService],
  exports: [DeliveryService],
})
export class NotificationsModule {}
