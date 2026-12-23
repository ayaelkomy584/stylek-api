-- A branch's address in letters, printed on its card and encoded in its QR.
-- Nullable at first so existing rows can be backfilled; every branch created from
-- now on gets one at creation.
ALTER TABLE "branches" ADD COLUMN "slug" VARCHAR(60);

CREATE UNIQUE INDEX "branches_slug_key" ON "branches"("slug");
