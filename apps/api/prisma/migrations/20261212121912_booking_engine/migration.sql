-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "assigned_by" UUID,
ADD COLUMN     "expires_at" TIMESTAMPTZ(6),
ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "free_cancel_hours" INTEGER,
ADD COLUMN     "max_concurrent_bookings" INTEGER,
ADD COLUMN     "no_show_grace_minutes" INTEGER,
ADD COLUMN     "pending_hold_minutes" INTEGER NOT NULL DEFAULT 15;
