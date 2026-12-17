-- The day a queue customer asked for. It was accepted by the API and written
-- nowhere, so the shop could not tell which day a walk-in wanted.
ALTER TABLE "bookings" ADD COLUMN "requested_date" DATE;
