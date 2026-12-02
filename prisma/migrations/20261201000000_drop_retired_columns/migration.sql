-- Columns the schema already left, dropped (the two-PR column rule: each left
-- schema.prisma in an earlier PR, so no running build selects them).

-- The two belief lists the KPIs replaced (2026-11-24); 20261124060000 copied
-- every one into "kpis" first.
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "keyAssumptions";
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "invalidationConds";

-- Folded into the opinion (2026-11-24). Every live stock has an opinion; the
-- rows with this and no opinion are all retired or passed.
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "variantView";

-- An orphan nothing read (20260911150000), and the V1/V2 prompt flag nothing
-- has read since 2026-05-16.
ALTER TABLE "AgentConfig" DROP COLUMN IF EXISTS "maxRiskPct";
ALTER TABLE "AgentConfig" DROP COLUMN IF EXISTS "useV2Prompt";
