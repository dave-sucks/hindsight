-- The owner's per-analyst Discovery switch: off for every analyst.
ALTER TABLE "AgentConfig" ADD COLUMN "discoveryEnabled" BOOLEAN NOT NULL DEFAULT false;
