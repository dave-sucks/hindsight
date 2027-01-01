-- Every version of a report's estimates and results, with the evening we saw it
-- (lib/market-data/report-results.ts). Additive: no existing table changes.

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReportResultVersion" (
    "symbol" TEXT NOT NULL,
    "reportDate" TEXT NOT NULL,
    "seenAt" TEXT NOT NULL,
    "hour" TEXT,
    "epsActual" DOUBLE PRECISION,
    "epsEstimate" DOUBLE PRECISION,
    "revenueActual" DOUBLE PRECISION,
    "revenueEstimate" DOUBLE PRECISION,
    "quarter" INTEGER,
    "year" INTEGER,

    -- The latest version of one report is the last row of its key.
    CONSTRAINT "ReportResultVersion_pkey" PRIMARY KEY ("symbol","reportDate","seenAt")
);

-- CreateIndex: the evening import reads a window of report dates.
CREATE INDEX IF NOT EXISTS "ReportResultVersion_reportDate_idx" ON "ReportResultVersion"("reportDate");

ALTER TABLE "ReportResultVersion" ENABLE ROW LEVEL SECURITY;
