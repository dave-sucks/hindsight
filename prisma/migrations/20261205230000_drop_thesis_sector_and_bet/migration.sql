-- Review 1.14, the last step: the two thesis columns the GICS work retired,
-- dropped once the code that stopped reading them is live (the #1255/#1256 way).
-- Thesis.sector: empty on every thesis and written by nothing; a stock's
-- sector is its saved GICS place (StockInfo.gicsSubIndustry, expert review 1.14-2).
-- Thesis.bet: the Writer's one-bet label, replaced by the account's shares by
-- GICS industry and sector (expert review 1.14-1). Nothing is copied.
-- Both left schema.prisma in #1286 and #1292, so no running build selects them.

ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "sector";
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "bet";
