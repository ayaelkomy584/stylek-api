-- A service decides for itself whether it appears on the branch's public page.
-- Default true so nothing that exists today disappears from a page.
ALTER TABLE "services" ADD COLUMN "is_public" BOOLEAN NOT NULL DEFAULT true;

-- One ticket and one booking can carry several services. service_id stays the
-- primary (the first picked) so every existing reader keeps working.
ALTER TABLE "bookings" ADD COLUMN "service_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
UPDATE "bookings" SET "service_ids" = ARRAY["service_id"] WHERE "service_id" IS NOT NULL;
ALTER TABLE "queue_entries" ADD COLUMN "service_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
UPDATE "queue_entries" SET "service_ids" = ARRAY["service_id"] WHERE "service_id" IS NOT NULL;
