-- Integrity constraints that Prisma's schema language cannot express.
-- These are the guards the booking, RBAC and OTP rules depend on.

-- One grant of the same role, in the same scope, for the same user.
CREATE UNIQUE INDEX "user_roles_unique_grant"
  ON "user_roles" ("user_id", "role_id",
    COALESCE("business_id", '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE("branch_id",  '00000000-0000-0000-0000-000000000000'::uuid));

-- A client retry must not create a second booking.
CREATE UNIQUE INDEX "bookings_branch_idempotency_unique"
  ON "bookings" ("branch_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- One running subscription per branch.
CREATE UNIQUE INDEX "branch_subscriptions_running_unique"
  ON "branch_subscriptions" ("branch_id")
  WHERE "status" IN ('trialing', 'active');

-- Capacity and money guards.
ALTER TABLE "appointment_slots" ADD CONSTRAINT "appointment_slots_capacity_check"
  CHECK ("booked_count" >= 0 AND "booked_count" <= "capacity");
ALTER TABLE "appointment_slots" ADD CONSTRAINT "appointment_slots_time_check"
  CHECK ("ends_at" > "starts_at");
ALTER TABLE "services" ADD CONSTRAINT "services_price_check"
  CHECK ("price_egp" IS NULL OR "price_egp" >= 0);
ALTER TABLE "services" ADD CONSTRAINT "services_duration_check"
  CHECK ("duration_minutes" > 0);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_check"
  CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "branch_working_hours" ADD CONSTRAINT "branch_working_hours_weekday_check"
  CHECK ("weekday" BETWEEN 0 AND 6);
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_attempts_check"
  CHECK ("attempts" BETWEEN 0 AND 5);
