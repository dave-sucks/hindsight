-- The horizon label, dropped (g-horizons, step 2 of 2).
-- It left schema.prisma in step 1 (#1255), so no running build selects it.
-- Each playbook now says how old its research may get (researchAgeDays,
-- lib/agent/knowledge/setups.ts), and the before-an-event playbook is what
-- needs an event date. Nothing is copied: no other column was derived from it.

ALTER TABLE "Thesis" DROP COLUMN IF EXISTS "horizon";
