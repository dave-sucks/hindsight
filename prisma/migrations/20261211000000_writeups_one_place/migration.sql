-- The write-ups in one place (Hindsight Issues T-21, ER-150): every agent's
-- write-up is a RunEvent of type 'writeup' on the run that wrote it, kept by
-- the runner (lib/agent/writeups.ts). The MarketDigest and PortfolioDigest
-- tables are left as they are, read by nothing.

-- 1. The Portfolio Manager's and the look back's, kept as 'portfolio_writeup'.
UPDATE "RunEvent" SET "type" = 'writeup' WHERE "type" = 'portfolio_writeup';

-- 2. Each market digest, on the run that wrote it.
INSERT INTO "RunEvent" ("id", "runId", "type", "title", "message", "createdAt")
SELECT gen_random_uuid()::text, d."runId", 'writeup', 'Market Reviewer write-up', d."digest", d."createdAt"
FROM "MarketDigest" d
JOIN "ResearchRun" r ON r."id" = d."runId"
WHERE NOT EXISTS (SELECT 1 FROM "RunEvent" e WHERE e."runId" = d."runId" AND e."type" = 'writeup');

-- 3. Each evening summary the model wrote, on the run that wrote it: the
-- book's newest PORTFOLIO_DIGEST run that started that New York day, by the
-- time the row was written. A row from before the summary ran as a run, or one
-- the code wrote when the model failed ('fallback'), has no run to go on.
INSERT INTO "RunEvent" ("id", "runId", "type", "title", "message", "createdAt")
SELECT gen_random_uuid()::text, r."id", 'writeup', 'Portfolio digest write-up', d."narrative", d."createdAt"
FROM "PortfolioDigest" d
JOIN LATERAL (
  SELECT x."id" FROM "ResearchRun" x
  WHERE x."accountId" = d."accountId"
    AND x."environment" = d."environment"
    AND x."mode" = 'PORTFOLIO_DIGEST'
    AND x."startedAt" <= d."createdAt"
    AND ((x."startedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York')::date = d."date"::date
  ORDER BY x."startedAt" DESC
  LIMIT 1
) r ON true
WHERE d."model" IS DISTINCT FROM 'fallback'
  AND NOT EXISTS (SELECT 1 FROM "RunEvent" e WHERE e."runId" = r."id" AND e."type" = 'writeup');
