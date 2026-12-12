-- CreateEnum
CREATE TYPE "account_type" AS ENUM ('customer', 'business');

-- CreateEnum
CREATE TYPE "gender" AS ENUM ('male', 'female', 'unspecified');

-- CreateEnum
CREATE TYPE "activity_type" AS ENUM ('barber', 'women_salon', 'makeup_artist', 'care_beauty');

-- CreateEnum
CREATE TYPE "payment_route" AS ENUM ('bank_transfer', 'wallet', 'cash', 'other');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "activity_type" "activity_type",
ADD COLUMN     "id_card_bytes" BYTEA,
ADD COLUMN     "id_card_content_type" VARCHAR(40),
ADD COLUMN     "id_card_updated_at" TIMESTAMPTZ(6),
ADD COLUMN     "owner_name" VARCHAR(120),
ADD COLUMN     "owner_phone" VARCHAR(20),
ADD COLUMN     "staff_count" INTEGER;

-- AlterTable
ALTER TABLE "otp_challenges" ADD COLUMN     "account_type" "account_type" NOT NULL DEFAULT 'customer',
ADD COLUMN     "email" VARCHAR(255);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "account_type" "account_type" NOT NULL DEFAULT 'customer',
ADD COLUMN     "date_of_birth" DATE,
ADD COLUMN     "first_name" VARCHAR(60),
ADD COLUMN     "gender" "gender" DEFAULT 'unspecified',
ADD COLUMN     "invite_code" VARCHAR(40),
ADD COLUMN     "last_name" VARCHAR(60);

-- CreateTable
CREATE TABLE "business_subscriptions" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "subscription_status" NOT NULL DEFAULT 'trialing',
    "trial_ends_at" TIMESTAMPTZ(6),
    "started_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),
    "price_locked_egp" DECIMAL(10,2),
    "activated_at" TIMESTAMPTZ(6),
    "activated_by" UUID,
    "payment_route" "payment_route",
    "payment_reference" VARCHAR(120),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_subscriptions_business_id_status_idx" ON "business_subscriptions"("business_id", "status");

-- CreateIndex
CREATE INDEX "business_subscriptions_ends_at_idx" ON "business_subscriptions"("ends_at");

-- AddForeignKey
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_subscriptions" ADD CONSTRAINT "business_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

