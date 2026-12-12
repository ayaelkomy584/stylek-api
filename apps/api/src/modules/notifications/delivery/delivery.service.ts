import { Injectable, Logger } from '@nestjs/common';
import { ConsoleChannel } from './console.channel';
import { EmailChannel } from './email.channel';
import { SmsChannel } from './sms.channel';
import type { DeliveryInput, DeliveryResult, MessageChannel } from './delivery.types';

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);
  private readonly channels: MessageChannel[];

  constructor(
    private readonly consoleChannel: ConsoleChannel,
    private readonly emailChannel: EmailChannel,
    private readonly smsChannel: SmsChannel,
  ) {
    this.channels = [this.consoleChannel, this.emailChannel, this.smsChannel];
  }

  /** Order comes from OTP_CHANNEL, e.g. "email,console". Unconfigured channels are skipped. */
  async send(input: DeliveryInput): Promise<DeliveryResult> {
    const order = (process.env.OTP_CHANNEL ?? 'email,console')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    for (const name of order) {
      const channel = this.channels.find((c) => c.name === name);
      if (!channel || !channel.isConfigured()) continue;
      if (channel.name === 'console' && process.env.NODE_ENV === 'production') continue;
      const result = await channel.send(input);
      if (result.delivered) return result;
    }
    this.logger.warn('no delivery channel delivered the message');
    return { channel: 'none', delivered: false };
  }
}
