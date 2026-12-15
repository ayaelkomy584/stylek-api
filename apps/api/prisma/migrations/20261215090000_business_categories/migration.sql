-- A business works in a set of categories, not one.
CREATE TABLE "business_categories" (
    "business_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_categories_pkey" PRIMARY KEY ("business_id","category_id")
);

CREATE INDEX "business_categories_category_id_idx" ON "business_categories"("category_id");

ALTER TABLE "business_categories" ADD CONSTRAINT "business_categories_business_id_fkey"
    FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "business_categories" ADD CONSTRAINT "business_categories_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing businesses keep working: seed the set from the categories their
-- branches already carry, so nothing disappears from search on the day this ships.
INSERT INTO "business_categories" ("business_id", "category_id")
SELECT DISTINCT b."business_id", bc."category_id"
FROM "branches" b
JOIN "branch_categories" bc ON bc."branch_id" = b."id"
WHERE b."deleted_at" IS NULL
ON CONFLICT DO NOTHING;
