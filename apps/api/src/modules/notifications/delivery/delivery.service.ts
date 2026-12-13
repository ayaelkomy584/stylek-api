import { Injectable, Logger } from '@nestjs/common';
import { BrevoChannel } from './brevo.channel';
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
    private readonly brevoChannel: BrevoChannel,
  ) {
    this.channels = [this.brevoChannel, this.consoleChannel, this.emailChannel, this.smsChannel];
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
      // Console is a development channel. A demo deployment can opt in explicitly
      // with ALLOW_CONSOLE_OTP=true, which is what makes the flow testable with no
      // e-mail provider connected. Without that flag production never logs codes.
      // Console is a development channel. A demo deployment opts in explicitly with
      // ALLOW_CONSOLE_OTP=true, or by running with DEMO_LOGIN=true, which is what
      // makes the whole signup flow testable with no e-mail provider connected.
      // Without one of those flags production never logs or returns codes.
      const demoConsoleAllowed =
        process.env.ALLOW_CONSOLE_OTP === 'true' || process.env.DEMO_LOGIN === 'true';
      if (channel.name === 'console' && process.env.NODE_ENV === 'production' && !demoConsoleAllowed) {
        continue;
      }
      const result = await channel.send(input);
      if (result.delivered) return result;
    }
    this.logger.warn('no delivery channel delivered the message');
    return { channel: 'none', delivered: false };
  }
}
