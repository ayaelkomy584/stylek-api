import { Global, Module } from '@nestjs/common';
import { BrevoChannel } from './delivery/brevo.channel';
import { ConsoleChannel } from './delivery/console.channel';
import { DeliveryService } from './delivery/delivery.service';
import { EmailChannel } from './delivery/email.channel';
import { SmsChannel } from './delivery/sms.channel';
import { FcmService } from './push/fcm.service';
import { PushService } from './push/push.service';
import { AppointmentReminderService } from './push/appointment-reminder.service';

@Global()
@Module({
  providers: [BrevoChannel, ConsoleChannel, EmailChannel, SmsChannel, DeliveryService, FcmService, PushService, AppointmentReminderService],
  exports: [DeliveryService, PushService, FcmService, AppointmentReminderService],
})
export class NotificationsModule {}
