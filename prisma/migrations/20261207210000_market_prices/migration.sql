-- Review 5.9-1: the whole market's stock list and a year of daily prices,
-- filled each trading evening (lib/inngest/functions/market-prices.ts).
CREATE TABLE IF NOT EXISTS "StockListing" (
    "symbol" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "marketCap" DOUBLE PRECISION,
    "vendorSector" TEXT,
    "vendorIndustry" TEXT,
    "ipoYear" INTEGER,
    "seenOn" TEXT NOT NULL,
    CONSTRAINT "StockListing_pkey" PRIMARY KEY ("symbol")
);

CREATE TABLE IF NOT EXISTS "DailyPrice" (
    "ticker" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "open" DOUBLE PRECISION NOT NULL,
    "high" DOUBLE PRECISION NOT NULL,
    "low" DOUBLE PRECISION NOT NULL,
    "close" DOUBLE PRECISION NOT NULL,
    "volume" DOUBLE PRECISION NOT NULL,
    CONSTRAINT "DailyPrice_pkey" PRIMARY KEY ("ticker", "date")
);

-- Every public table is RLS-locked (2026-06-10 lockdown). Prisma connects as
-- the owner and bypasses RLS; the anon key must see nothing.
ALTER TABLE "StockListing" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DailyPrice" ENABLE ROW LEVEL SECURITY;
