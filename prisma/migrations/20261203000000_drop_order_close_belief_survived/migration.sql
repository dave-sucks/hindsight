-- The agent's "belief survived" flag on a sale, dropped. It left schema.prisma
-- in an earlier PR (the two-PR column rule), so no running build selects it.

-- Since 2026-12-03 every sale retires the stock as sold and the next morning's
-- Just sold look decides whether to watch it again; the sell tool no longer
-- asks the flag, and nothing reads it.
ALTER TABLE "Order" DROP COLUMN IF EXISTS "closeBeliefSurvived";
