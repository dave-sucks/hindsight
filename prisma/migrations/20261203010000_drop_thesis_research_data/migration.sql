-- The Writer's raw research block, dropped. It left schema.prisma in an
-- earlier PR (the two-PR column rule), so no running build selects it.

-- It was last written on 2026-10-30, when the Writer stopped sending it, and
-- nothing reads it: the research lives in the section columns (bullCase,
-- bearCase…). The old blocks on 152 rows go with it.
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "researchData";
