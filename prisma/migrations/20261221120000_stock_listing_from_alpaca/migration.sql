-- ER-248: the stock list comes from Alpaca, not Nasdaq's website. These four
-- columns were Nasdaq's words, filled nightly and read by nothing.
ALTER TABLE "StockListing"
    DROP COLUMN IF EXISTS "name",
    DROP COLUMN IF EXISTS "vendorSector",
    DROP COLUMN IF EXISTS "vendorIndustry",
    DROP COLUMN IF EXISTS "ipoYear";

-- Nasdaq's caps were a session behind the date they were saved under: Dec 16's
-- are at Dec 15's close (over the SEC's share counts, of 1,145 stocks that
-- moved over 3% on Dec 16, 672 match Dec 15's close and 7 match Dec 16's). The
-- evening job moves a cap from the close on "seenOn", so bring each to that
-- close once.
-- A stock with no close that day didn't move and stays as it is.
UPDATE "StockListing" AS l
SET "marketCap" = l."marketCap" * d."close" / p."close"
FROM "DailyPrice" AS d
CROSS JOIN LATERAL (
    SELECT "close" FROM "DailyPrice"
    WHERE "ticker" = d."ticker" AND "date" < d."date"
    ORDER BY "date" DESC LIMIT 1
) AS p
WHERE d."ticker" = l."symbol" AND d."date" = l."seenOn"
  AND l."marketCap" IS NOT NULL AND d."close" > 0 AND p."close" > 0;
