-- Expert review 1.14-2: each stock's place in GICS, saved once on its record.
CREATE TYPE "GicsSetBy" AS ENUM ('AGENT', 'OWNER');

ALTER TABLE "StockInfo" ADD COLUMN "gicsSubIndustry" TEXT;
ALTER TABLE "StockInfo" ADD COLUMN "gicsSetBy" "GicsSetBy";

-- Thesis.sector (empty on every thesis, written by nothing) left
-- schema.prisma here; its column is dropped once this is live, in the last
-- PR of the review (the #1255/#1256 way), so no running build selects it.
