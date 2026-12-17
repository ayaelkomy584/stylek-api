-- Booking mail counts itself here, so it cannot spend the login-code quota on
-- the shared Brevo account without anybody noticing.
CREATE TABLE "outbound_mails" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(20) NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outbound_mails_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "outbound_mails_kind_sent_at_idx" ON "outbound_mails" ("kind", "sent_at");
