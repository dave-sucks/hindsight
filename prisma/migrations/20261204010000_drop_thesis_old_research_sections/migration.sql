-- The six old research sections, dropped. They left schema.prisma in an
-- earlier PR (the two-PR column rule), so no running build selects them.

-- Nothing has written them since #1031 (2026-11-18), so a refresh couldn't
-- correct them; no agent read them and no screen drew them. The old
-- sections on 151 rows go with them (23 of them watches or holdings).
ALTER TABLE "Thesis"
  DROP COLUMN IF EXISTS "recentCatalysts",
  DROP COLUMN IF EXISTS "fundamentals",
  DROP COLUMN IF EXISTS "latestEarnings",
  DROP COLUMN IF EXISTS "catalystsAndEvents",
  DROP COLUMN IF EXISTS "analystConsensus",
  DROP COLUMN IF EXISTS "insiderTechnical";
