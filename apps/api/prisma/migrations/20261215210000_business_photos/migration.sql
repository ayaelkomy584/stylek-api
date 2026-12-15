-- Shop photos live in the database beside the avatar: Neon is external storage,
-- so a Render restart or redeploy cannot lose them.
CREATE TABLE "business_photos" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "image_bytes" BYTEA NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_photos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "business_photos_business_id_position_key" ON "business_photos"("business_id", "position");
CREATE INDEX "business_photos_business_id_idx" ON "business_photos"("business_id");

ALTER TABLE "business_photos" ADD CONSTRAINT "business_photos_business_id_fkey"
    FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
