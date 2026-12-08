-- Each company's reported figures from the SEC, and the screen table's growth and margin columns: review 5.9-1 and 5.9-2.
CREATE TABLE "CompanyPeriod" (
    "ticker" TEXT NOT NULL,
    "frame" TEXT NOT NULL,
    "cik" INTEGER NOT NULL,
    "start" TEXT,
    "end" TEXT NOT NULL,
    "revenue" DOUBLE PRECISION,
    "netIncome" DOUBLE PRECISION,
    "eps" DOUBLE PRECISION,
    "grossProfit" DOUBLE PRECISION,
    "operatingIncome" DOUBLE PRECISION,
    "operatingCashFlow" DOUBLE PRECISION,
    "capex" DOUBLE PRECISION,
    "equity" DOUBLE PRECISION,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyPeriod_pkey" PRIMARY KEY ("ticker","frame")
);

CREATE INDEX "CompanyPeriod_frame_idx" ON "CompanyPeriod"("frame");

ALTER TABLE "ScreenRow" ADD COLUMN "revenueGrowthQ" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "revenueGrowthTtm" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "epsGrowthQ" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "epsGrowthTtm" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "grossMargin" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "operatingMargin" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "returnOnEquity" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "fcfMargin" DOUBLE PRECISION;
ALTER TABLE "ScreenRow" ADD COLUMN "lastQuarterEnd" TEXT;
