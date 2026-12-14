import { Global, Module } from '@nestjs/common';
import { BrevoChannel } from './delivery/brevo.channel';
import { ConsoleChannel } from './delivery/console.channel';
import { DeliveryService } from './delivery/delivery.service';
import { EmailChannel } from './delivery/email.channel';
import { SmsChannel } from './delivery/sms.channel';
import { FcmService } from './push/fcm.service';
import { PushService } from './push/push.service';
import { AppointmentReminderService } from './push/appointment-reminder.service';
import { NotificationsService } from './inbox/notifications.service';
import { NotificationsController } from './inbox/notifications.controller';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [BrevoChannel, ConsoleChannel, EmailChannel, SmsChannel, DeliveryService, FcmService, PushService, AppointmentReminderService, NotificationsService],
  exports: [DeliveryService, PushService, FcmService, AppointmentReminderService, NotificationsService],
})
export class NotificationsModule {}
