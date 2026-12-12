/*
  Warnings:

  - You are about to drop the column `logo_url` on the `businesses` table. All the data in the column will be lost.
  - You are about to drop the column `avatar_url` on the `users` table. All the data in the column will be lost.
  - You are about to drop the `media_assets` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "media_assets" DROP CONSTRAINT "media_assets_uploaded_by_fkey";

-- AlterTable
ALTER TABLE "businesses" DROP COLUMN "logo_url";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "avatar_url";

-- DropTable
DROP TABLE "media_assets";

-- DropEnum
DROP TYPE "media_status";
