-- Devices that receive pushes, and the reminders already sent for an appointment.
CREATE TABLE "device_tokens" (
  "id"           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"      UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token"        VARCHAR(400) NOT NULL UNIQUE,
  "platform"     VARCHAR(10) NOT NULL,
  "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "failed_at"    TIMESTAMPTZ(6)
);
CREATE INDEX "device_tokens_user_id_idx" ON "device_tokens" ("user_id");

CREATE TABLE "appointment_reminders" (
  "id"         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "booking_id" UUID NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
  "kind"       VARCHAR(6) NOT NULL,
  "sent_at"    TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "appointment_reminders_booking_id_kind_key" UNIQUE ("booking_id", "kind")
);
CREATE INDEX "appointment_reminders_sent_at_idx" ON "appointment_reminders" ("sent_at");
