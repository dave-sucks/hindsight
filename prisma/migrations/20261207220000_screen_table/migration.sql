-- Review 5.9-1: the evening screen table and the report results it reads
-- (lib/market-data/screen-table.ts, lib/market-data/report-results.ts).

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReportResult" (
    "symbol" TEXT NOT NULL,
    "reportDate" TEXT NOT NULL,
    "hour" TEXT,
    "epsActual" DOUBLE PRECISION,
    "epsEstimate" DOUBLE PRECISION,
    "revenueActual" DOUBLE PRECISION,
    "revenueEstimate" DOUBLE PRECISION,
    "quarter" INTEGER,
    "year" INTEGER,

    CONSTRAINT "ReportResult_pkey" PRIMARY KEY ("symbol","reportDate")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ScreenRow" (
    "ticker" TEXT NOT NULL,
    "asOf" TEXT NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "close" DOUBLE PRECISION NOT NULL,
    "changePct" DOUBLE PRECISION,
    "gapPct" DOUBLE PRECISION,
    "volumeRatio" DOUBLE PRECISION,
    "dollarVolume50" DOUBLE PRECISION,
    "adrPct" DOUBLE PRECISION,
    "moveVsAdr" DOUBLE PRECISION,
    "move5dPct" DOUBLE PRECISION,
    "move20dPct" DOUBLE PRECISION,
    "vsSma10" DOUBLE PRECISION,
    "vsSma21" DOUBLE PRECISION,
    "vsSma50" DOUBLE PRECISION,
    "vsSma150" DOUBLE PRECISION,
    "vsSma200" DOUBLE PRECISION,
    "sma50Rising" BOOLEAN,
    "sma200Rising" BOOLEAN,
    "trend" TEXT,
    "trendTemplatePassed" INTEGER,
    "strength1M" DOUBLE PRECISION,
    "strength3M" DOUBLE PRECISION,
    "strength6M" DOUBLE PRECISION,
    "strength12M" DOUBLE PRECISION,
    "strengthRank" INTEGER,
    "pctFromHigh52" DOUBLE PRECISION,
    "daysSinceHigh" INTEGER,
    "pctFromHigh20" DOUBLE PRECISION,
    "baseDays" INTEGER,
    "baseDepthPct" DOUBLE PRECISION,
    "higherLowPct" DOUBLE PRECISION,
    "rsi14" DOUBLE PRECISION,
    "lastReportDate" TEXT,
    "epsSurprisePct" DOUBLE PRECISION,
    "revenueSurprisePct" DOUBLE PRECISION,
    "reportDayMovePct" DOUBLE PRECISION,
    "reportDayVolumeRatio" DOUBLE PRECISION,
    "reportSessionsAgo" INTEGER,
    "nextReportDate" TEXT,

    CONSTRAINT "ScreenRow_pkey" PRIMARY KEY ("ticker")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReportResult_reportDate_idx" ON "ReportResult"("reportDate");


-- Every public table is RLS-locked (2026-06-10 lockdown).
ALTER TABLE "ReportResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ScreenRow" ENABLE ROW LEVEL SECURITY;
