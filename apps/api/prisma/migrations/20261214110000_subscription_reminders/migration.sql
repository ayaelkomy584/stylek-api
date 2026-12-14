-- Reminders owed before a subscription ends: seven days, three, one, and the day itself.
CREATE TABLE "subscription_reminders" (
  "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "business_id"     UUID NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "subscription_id" UUID NOT NULL,
  "kind"            VARCHAR(4) NOT NULL,
  "due_at"          TIMESTAMPTZ(6) NOT NULL,
  "sent_at"         TIMESTAMPTZ(6),
  "channel"         VARCHAR(20),
  "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "subscription_reminders_subscription_id_kind_key" UNIQUE ("subscription_id", "kind")
);
CREATE INDEX "subscription_reminders_sent_at_due_at_idx" ON "subscription_reminders" ("sent_at", "due_at");
