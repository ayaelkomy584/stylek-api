-- A centre invites its own customers, and a running count of the ones who
-- actually book earns it free months. Everything here is the ground that
-- programme stands on; nothing in it awards anything on its own.

-- 1. The centre's code: six characters, generated once, read off a screen and
--    typed by a customer. Existing centres get one now, from the md5 of their id
--    so the same centre always lands on the same code in a re-run, with the
--    ambiguous characters mapped out.
ALTER TABLE "businesses" ADD COLUMN "invite_code" VARCHAR(12);
UPDATE "businesses"
   SET "invite_code" = translate(upper(substr(md5(id::text), 1, 6)), '01OI', '2345')
 WHERE "invite_code" IS NULL;
ALTER TABLE "businesses" ALTER COLUMN "invite_code" SET NOT NULL;
CREATE UNIQUE INDEX "businesses_invite_code_key" ON "businesses" ("invite_code");

-- 2. Who brought this customer. Written once at signup and never moved, so a
--    later signup cannot steal an attribution.
ALTER TABLE "users"
  ADD COLUMN "invited_by_business_id" UUID,
  ADD COLUMN "invited_by_code" VARCHAR(12),
  ADD COLUMN "invited_at" TIMESTAMPTZ(6);
ALTER TABLE "users"
  ADD CONSTRAINT "users_invited_by_business_id_fkey"
  FOREIGN KEY ("invited_by_business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "users_invited_by_business_id_idx" ON "users" ("invited_by_business_id");

-- 3. A marker for fixture rows, so a reward rule never has to guess from an
--    Arabic name tag or a phone prefix.
ALTER TABLE "users" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "businesses" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;
UPDATE "users" SET "is_test" = true
 WHERE "email" LIKE '%@fixture.invalid' OR "phone" LIKE '+999%' OR "full_name" LIKE '%بيانات تجريبية%';
UPDATE "businesses" SET "is_test" = true WHERE "name_ar" LIKE '%بيانات تجريبية%';

-- 4. The running count: one row per customer a centre brought, revoked rather
--    than deleted when the booking behind it stops being completed.
CREATE TABLE "business_invite_credits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "customer_user_id" UUID NOT NULL,
  "booking_id" UUID NOT NULL,
  "qualified_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMPTZ(6),
  "revoke_reason" VARCHAR(40),
  CONSTRAINT "business_invite_credits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "business_invite_credits_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "business_invite_credits_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "business_invite_credits_business_id_customer_user_id_key"
  ON "business_invite_credits" ("business_id", "customer_user_id");
CREATE INDEX "business_invite_credits_business_id_revoked_at_idx"
  ON "business_invite_credits" ("business_id", "revoked_at");
CREATE INDEX "business_invite_credits_booking_id_idx" ON "business_invite_credits" ("booking_id");

-- 5. The months granted. The ordinal is what makes a grant idempotent and lets a
--    second crossing stand on its own.
CREATE TABLE "business_rewards" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "ordinal" INTEGER NOT NULL,
  "threshold" INTEGER NOT NULL,
  "months" INTEGER NOT NULL DEFAULT 1,
  "counted" INTEGER NOT NULL,
  "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "subscription_id" UUID,
  "ends_before" TIMESTAMPTZ(6),
  "ends_after" TIMESTAMPTZ(6),
  "questionable_at" TIMESTAMPTZ(6),
  "questionable_why" VARCHAR(60),
  CONSTRAINT "business_rewards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "business_rewards_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "business_rewards_business_id_ordinal_key" ON "business_rewards" ("business_id", "ordinal");
CREATE INDEX "business_rewards_business_id_granted_at_idx" ON "business_rewards" ("business_id", "granted_at");
