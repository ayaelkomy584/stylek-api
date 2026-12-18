-- A claim and a delivery are two different facts. The row is inserted before the
-- push is attempted, so an unmarked row could be a claim whose process died or a
-- push that went out and failed to be marked. Nothing could tell them apart, and
-- a stuck claim blocks that moment forever, so the customer never hears it.
ALTER TABLE "appointment_reminders"
  ADD COLUMN "state" VARCHAR(10) NOT NULL DEFAULT 'claimed';

-- Rows that were marked were delivered; everything else is an unconfirmed claim.
UPDATE "appointment_reminders" SET "state" = 'sent' WHERE "sent_at" IS NOT NULL;

-- The reaper asks for claims older than a cutoff, so give it that path.
CREATE INDEX "appointment_reminders_state_created_at_idx"
  ON "appointment_reminders" ("state", "created_at");
