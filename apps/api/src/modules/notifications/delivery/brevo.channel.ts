import { Injectable, Logger } from '@nestjs/common';
import type { DeliveryInput, DeliveryResult, MessageChannel } from './delivery.types';

/**
 * Brevo over HTTPS. Render's free web services cannot open outbound SMTP
 * connections (ports 25, 465 and 587 are blocked), so the transactional API on
 * port 443 is the only route that works from this host. Configured with
 * BREVO_API_KEY; the sender must already be a verified sender on that account.
 */
@Injectable()
export class BrevoChannel implements MessageChannel {
  readonly name = 'brevo';
  private readonly logger = new Logger('Delivery:brevo');

  isConfigured(): boolean {
    return Boolean(process.env.BREVO_API_KEY && (process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM));
  }

  async send(input: DeliveryInput): Promise<DeliveryResult> {
    if (!this.isConfigured()) return { channel: this.name, delivered: false };
    const senderEmail = process.env.BREVO_SENDER_EMAIL ?? extractAddress(process.env.SMTP_FROM ?? '');
    const senderName = process.env.BREVO_SENDER_NAME ?? 'STYLEK';
    if (!senderEmail) return { channel: this.name, delivered: false };
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY as string,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: senderEmail, name: senderName },
          to: [{ email: input.to }],
          subject: input.subject,
          textContent: input.body,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        this.logger.warn(`brevo rejected the message: ${res.status} ${detail.slice(0, 200)}`);
        return { channel: this.name, delivered: false };
      }
      const body = (await res.json().catch(() => ({}))) as { messageId?: string };
      this.logger.log(`sent to=${input.to} messageId=${body.messageId ?? 'unknown'}`);
      return { channel: this.name, delivered: true };
    } catch (error) {
      this.logger.warn(`brevo send failed: ${(error as Error).message}`);
      return { channel: this.name, delivered: false };
    }
  }
}

function extractAddress(value: string): string | null {
  const match = value.match(/<([^>]+)>/);
  if (match) return match[1].trim();
  const plain = value.trim();
  return plain.includes('@') ? plain : null;
}
