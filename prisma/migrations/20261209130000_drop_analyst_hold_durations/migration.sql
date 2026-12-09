-- The analyst's Hold Duration setting is gone (owner's yes, Dec 9, 2026):
-- every run was sent "Hold style: SWING, POSITION" with no instruction
-- saying what it meant, and the form showed only its first value. Each
-- playbook's words say how long its trade is held.
ALTER TABLE "AgentConfig" DROP COLUMN "holdDurations";
