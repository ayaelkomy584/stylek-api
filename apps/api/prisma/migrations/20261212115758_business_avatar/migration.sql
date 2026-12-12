-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "avatar_bytes" BYTEA,
ADD COLUMN     "avatar_content_type" VARCHAR(40),
ADD COLUMN     "avatar_updated_at" TIMESTAMPTZ(6);
