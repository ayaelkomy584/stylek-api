-- CreateEnum
CREATE TYPE "deposit_status" AS ENUM ('not_required', 'awaiting_transfer', 'transfer_claimed', 'received', 'not_received');

-- CreateEnum
CREATE TYPE "payment_channel" AS ENUM ('vodafone_cash', 'instapay', 'bank_transfer', 'other');

-- AlterEnum
ALTER TYPE "booking_status" ADD VALUE 'deposit_pending';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "deposit_claimed_at" TIMESTAMPTZ(6),
ADD COLUMN     "deposit_received_at" TIMESTAMPTZ(6),
ADD COLUMN     "deposit_received_by" UUID,
ADD COLUMN     "deposit_status" "deposit_status" NOT NULL DEFAULT 'not_required';

-- CreateTable
CREATE TABLE "branch_payment_details" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "channel" "payment_channel" NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "account_value" VARCHAR(120) NOT NULL,
    "holder_name" VARCHAR(120),
    "instructions" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branch_payment_details_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_payment_details_branch_id_is_active_idx" ON "branch_payment_details"("branch_id", "is_active");

-- AddForeignKey
ALTER TABLE "branch_payment_details" ADD CONSTRAINT "branch_payment_details_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
