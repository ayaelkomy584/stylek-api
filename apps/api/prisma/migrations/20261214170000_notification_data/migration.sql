-- A notification is a type and a payload; the sentence is the app's job.
-- The table was empty, so nothing is lost by dropping the two text columns.
ALTER TABLE notifications DROP COLUMN title_ar, DROP COLUMN body_ar;
CREATE INDEX IF NOT EXISTS notifications_user_id_created_at_idx ON notifications ("user_id", "created_at" DESC);
