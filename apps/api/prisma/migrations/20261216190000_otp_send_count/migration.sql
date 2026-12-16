-- The service-wide code budget counts what was actually sent, not what was
-- attempted: a challenge whose delivery failed must not spend the allowance.
ALTER TABLE "otp_challenges" ADD COLUMN "delivered_at" timestamptz(6);
CREATE INDEX "otp_challenges_delivered_at_idx" ON "otp_challenges" ("delivered_at" DESC);
