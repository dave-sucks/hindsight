-- ER-248: the stock list comes from Alpaca, not Nasdaq's website. These four
-- columns were Nasdaq's words, filled nightly and read by nothing.
ALTER TABLE "StockListing"
    DROP COLUMN IF EXISTS "name",
    DROP COLUMN IF EXISTS "vendorSector",
    DROP COLUMN IF EXISTS "vendorIndustry",
    DROP COLUMN IF EXISTS "ipoYear";
