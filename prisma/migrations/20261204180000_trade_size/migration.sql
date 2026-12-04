-- Sizing is two dollar settings per analyst (the owner's decision, Dec 3, 2026,
-- expert review gap g-sizing-ways): Trade size, what a new buy spends, and
-- Most in one stock, adds included. The agent buys in full or half; an add is
-- half. Nothing is sized from the stop any more.

-- Trade size starts at each analyst's largest trade, the owner's own number.
ALTER TABLE "AgentConfig" RENAME COLUMN "maxPositionSize" TO "tradeSize";

-- Most in one stock: 0 meant twice the largest trade, read live. Written out,
-- so the value on the screen is the value that binds.
UPDATE "AgentConfig" SET "maxPositionTotal" = 2 * "tradeSize" WHERE "maxPositionTotal" <= 0;
UPDATE "AgentConfig" SET "maxPositionTotal" = "tradeSize" WHERE "maxPositionTotal" < "tradeSize";
ALTER TABLE "AgentConfig" ALTER COLUMN "maxPositionTotal" SET DEFAULT 16000;

-- Smallest trade goes: a buy is the trade size or half of it.
ALTER TABLE "AgentConfig" DROP COLUMN "minPositionSize";

-- riskPct stays: it sizes nothing, and the floor-risk flag still reads it
-- (lib/agent/floor-risk.ts) until that flag's own review.
