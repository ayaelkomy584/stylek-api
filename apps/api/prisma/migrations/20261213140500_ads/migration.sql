-- Platform announcements shown as a strip when the app opens.
CREATE TABLE "ads" (
    "id" UUID NOT NULL,
    "title_ar" VARCHAR(120) NOT NULL,
    "body_ar" VARCHAR(280),
    "image_bytes" BYTEA,
    "image_content_type" VARCHAR(40),
    "image_updated_at" TIMESTAMPTZ(6),
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "business_id" UUID,
    "branch_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ads_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ads_is_active_starts_at_ends_at_idx" ON "ads"("is_active", "starts_at", "ends_at");
CREATE INDEX "ads_business_id_idx" ON "ads"("business_id");
CREATE INDEX "ads_branch_id_idx" ON "ads"("branch_id");

ALTER TABLE "ads" ADD CONSTRAINT "ads_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ads" ADD CONSTRAINT "ads_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
