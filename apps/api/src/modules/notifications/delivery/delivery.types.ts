export type DeliveryInput = {
  /** Destination handle: a phone number today, an e-mail address for the e-mail channel. */
  to: string;
  subject: string;
  body: string;
  /** The one-time code, when the message carries one. Only the console channel echoes it back. */
  code?: string;
};

export type DeliveryResult = {
  channel: string;
  delivered: boolean;
  /** Present only when the channel is allowed to reveal the code (development console). */
  preview?: string;
};

export interface MessageChannel {
  readonly name: string;
  isConfigured(): boolean;
  send(input: DeliveryInput): Promise<DeliveryResult>;
}
