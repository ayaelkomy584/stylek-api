-- A guest who books from the branch page gets a real customer row, marked guest
-- and unverified, so every downstream path keeps a customer to point at. When
-- that phone signs up, the signup claims this row instead of creating a second.
ALTER TABLE "users" ADD COLUMN "is_guest" BOOLEAN NOT NULL DEFAULT false;

-- Where a booking came from: the app, the printed code at the counter, or staff.
ALTER TABLE "bookings" ADD COLUMN "source" VARCHAR(20) NOT NULL DEFAULT 'app';
