import { Global, Module } from '@nestjs/common';
import { BrevoChannel } from './delivery/brevo.channel';
import { ConsoleChannel } from './delivery/console.channel';
import { DeliveryService } from './delivery/delivery.service';
import { EmailChannel } from './delivery/email.channel';
import { SmsChannel } from './delivery/sms.channel';

@Global()
@Module({
  providers: [BrevoChannel, ConsoleChannel, EmailChannel, SmsChannel, DeliveryService],
  exports: [DeliveryService],
})
export class NotificationsModule {}
