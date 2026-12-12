-- The branch's IANA timezone. Opening hours are wall-clock times in this zone,
-- so slots must be generated here rather than in UTC (Egypt has DST again).
ALTER TABLE "branches" ADD COLUMN "timezone" VARCHAR(64) NOT NULL DEFAULT 'Africa/Cairo';
