-- A customer standing in the shop can take a ticket from the branch's QR page
-- without an account: the ticket then carries the name they typed and the
-- service they asked for, and no booking row at all.
ALTER TABLE "queue_entries" ADD COLUMN "visitor_name" VARCHAR(80);
ALTER TABLE "queue_entries" ADD COLUMN "service_id" UUID;

ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_service_id_fkey"
    FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
