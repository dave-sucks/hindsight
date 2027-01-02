-- Each pull of a stock's estimates from Alpha Vantage, kept as received with the time we stored it. Row level security on, with no policy: only the server reads it.
CREATE TABLE "EstimatePull" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "pulledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL,
    "payload" JSONB NOT NULL,

    CONSTRAINT "EstimatePull_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EstimatePull_ticker_pulledAt_idx" ON "EstimatePull"("ticker", "pulledAt");

ALTER TABLE "EstimatePull" ENABLE ROW LEVEL SECURITY;
