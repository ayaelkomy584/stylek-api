-- Removing a branch or a service hides it; it never destroys booking history.
ALTER TABLE "branches" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
ALTER TABLE "services" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

CREATE INDEX "branches_deleted_at_idx" ON "branches"("deleted_at");
CREATE INDEX "services_deleted_at_idx" ON "services"("deleted_at");
