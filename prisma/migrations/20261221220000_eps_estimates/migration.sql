-- The analysts' average EPS estimates, now and a month ago, from Alpha Vantage. Row level security on, with no policy: only the server reads it.
CREATE TABLE "EpsEstimate" (
    "ticker" TEXT NOT NULL,
    "asOf" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "quarterEnd" TEXT,
    "quarterEps" DOUBLE PRECISION,
    "quarterEpsMonthAgo" DOUBLE PRECISION,
    "yearEnd" TEXT,
    "yearEps" DOUBLE PRECISION,
    "yearEpsMonthAgo" DOUBLE PRECISION,

    CONSTRAINT "EpsEstimate_pkey" PRIMARY KEY ("ticker")
);

ALTER TABLE "EpsEstimate" ENABLE ROW LEVEL SECURITY;
