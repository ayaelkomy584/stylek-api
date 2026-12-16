-- The lapse sweep asks for pending rows whose hold ran out, oldest first. Without
-- this index that question reads every pending booking on the platform.
CREATE INDEX "bookings_status_expires_at_idx" ON "bookings" ("status", "expires_at");
