-- The card has two sides. The back is stored next to the front and is optional:
-- a centre that uploads only the front is still a complete upload.
ALTER TABLE "businesses"
  ADD COLUMN "id_card_back_bytes" BYTEA,
  ADD COLUMN "id_card_back_content_type" VARCHAR(40),
  ADD COLUMN "id_card_back_updated_at" TIMESTAMPTZ(6);
