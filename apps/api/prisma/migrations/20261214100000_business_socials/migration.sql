-- Social pages a business shows on its profile. Nullable on purpose: a business
-- with none is normal, and the API still answers four keys with nulls.
ALTER TABLE businesses
  ADD COLUMN social_facebook  VARCHAR(300),
  ADD COLUMN social_instagram VARCHAR(300),
  ADD COLUMN social_tiktok    VARCHAR(300),
  ADD COLUMN social_whatsapp  VARCHAR(300);
