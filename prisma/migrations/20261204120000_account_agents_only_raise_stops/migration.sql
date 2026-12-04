-- Agents can only raise a stop: the owner's switch in Settings → Triggers,
-- on by default, so every account keeps the rule it had in code.
ALTER TABLE "Account" ADD COLUMN "agentsOnlyRaiseStops" BOOLEAN NOT NULL DEFAULT true;
