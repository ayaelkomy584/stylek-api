import { Injectable, Logger } from '@nestjs/common';
import type { DeliveryInput, DeliveryResult, MessageChannel } from './delivery.types';

/**
 * Development channel: writes the message to the API log and returns the code
 * so the app can show it on screen. Never selected when NODE_ENV=production.
 */
@Injectable()
export class ConsoleChannel implements MessageChannel {
  readonly name = 'console';
  private readonly logger = new Logger('Delivery:console');

  isConfigured(): boolean {
    return true;
  }

  async send(input: DeliveryInput): Promise<DeliveryResult> {
    this.logger.log(`to=${input.to} subject="${input.subject}" body="${input.body}"`);
    return { channel: this.name, delivered: true, preview: input.code };
  }
}
