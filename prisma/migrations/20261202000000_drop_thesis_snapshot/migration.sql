-- The old research summary, dropped. It left schema.prisma in an earlier PR
-- (the two-PR column rule), so no running build selects it.

-- The opinion ("outlookReason") replaced it on 2026-11-24. Every holding has
-- an opinion; the one watch without one has no view yet, and its text is in
-- its Activity. The Writer's note it copied stays the Activity line.
ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "snapshot";
