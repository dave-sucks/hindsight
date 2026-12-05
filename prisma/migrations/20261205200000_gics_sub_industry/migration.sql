-- Expert review 1.14-2: each stock's place in GICS, saved once on its record.
CREATE TYPE "GicsSetBy" AS ENUM ('AGENT', 'OWNER');

ALTER TABLE "StockInfo" ADD COLUMN "gicsSubIndustry" TEXT;
ALTER TABLE "StockInfo" ADD COLUMN "gicsSetBy" "GicsSetBy";

-- Empty on every thesis and written by nothing.
ALTER TABLE "Thesis" DROP COLUMN "sector";
