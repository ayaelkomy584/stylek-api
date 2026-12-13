-- The launch discount is a time window, not a permanent flag.
ALTER TABLE "subscription_plans" ADD COLUMN "launch_ends_at" TIMESTAMPTZ(6);
