-- How a run ended when it didn't complete: a short reason and one line (lib/agent/run-end.ts).
ALTER TABLE "ResearchRun" ADD COLUMN IF NOT EXISTS "endReason" TEXT;
ALTER TABLE "ResearchRun" ADD COLUMN IF NOT EXISTS "endNote" TEXT;
