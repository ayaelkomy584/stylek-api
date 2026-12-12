import { Injectable } from '@nestjs/common';
import type { DeliveryInput, DeliveryResult, MessageChannel } from './delivery.types';

/**
 * Placeholder for the local SMS aggregator that will be added once the owner
 * approves a quote. Deliberately inert: it is never configured, never sends and
 * never charges. Adding the real provider means implementing this one method.
 */
@Injectable()
export class SmsChannel implements MessageChannel {
  readonly name = 'sms';

  isConfigured(): boolean {
    return false;
  }

  async send(_input: DeliveryInput): Promise<DeliveryResult> {
    return { channel: this.name, delivered: false };
  }
}
