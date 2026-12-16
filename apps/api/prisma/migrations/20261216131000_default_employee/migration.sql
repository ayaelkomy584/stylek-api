-- A new centre works its first chair itself: the owner is its default employee,
-- so a service created later always has somebody who can take it.
ALTER TABLE "employees" ADD COLUMN "is_default" BOOLEAN NOT NULL DEFAULT false;
