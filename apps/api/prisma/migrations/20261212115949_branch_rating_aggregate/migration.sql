-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "rating_average" DECIMAL(3,2),
ADD COLUMN     "rating_count" INTEGER NOT NULL DEFAULT 0;
