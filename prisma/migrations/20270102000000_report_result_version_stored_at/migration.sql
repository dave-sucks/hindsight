-- When each version of a report's estimates and results was stored. Additive:
-- a row already there takes the migration's own time, never an earlier one.
ALTER TABLE "ReportResultVersion" ADD COLUMN "storedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
