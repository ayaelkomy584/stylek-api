import { Injectable, Logger } from '@nestjs/common';
import type { DeliveryInput, DeliveryResult, MessageChannel } from './delivery.types';

/**
 * E-mail channel. Works with any free SMTP account (a Gmail app password, or a
 * free transactional tier) configured through environment variables. No account
 * is created by the project and nothing is charged: if the SMTP settings are
 * absent the channel reports itself unconfigured and the delivery service falls
 * back to the console in development.
 */
@Injectable()
export class EmailChannel implements MessageChannel {
  readonly name = 'email';
  private readonly logger = new Logger('Delivery:email');

  isConfigured(): boolean {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
  }

  async send(input: DeliveryInput): Promise<DeliveryResult> {
    if (!this.isConfigured()) {
      return { channel: this.name, delivered: false };
    }
    const nodemailer = await import('nodemailer');
    // Render's free services block outbound SMTP, so this channel must fail
    // fast and let the next one take over instead of hanging the request.
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER as string, pass: process.env.SMTP_PASSWORD as string },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
    });
    await transport.sendMail({
      from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
      to: input.to,
      subject: input.subject,
      text: input.body,
    });
    this.logger.log(`sent to=${input.to}`);
    return { channel: this.name, delivered: true };
  }
}
