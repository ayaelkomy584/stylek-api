import { Module } from '@nestjs/common';
import { SubscriptionJobsController, SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({ controllers: [SubscriptionsController, SubscriptionJobsController], providers: [SubscriptionsService], exports: [SubscriptionsService] })
export class SubscriptionsModule {}
