-- A holding must carry a sale: the owner's switch in Settings → Triggers,
-- on by default, so every account keeps the rule it had in code.
ALTER TABLE "Account" ADD COLUMN "holdingMustCarrySale" BOOLEAN NOT NULL DEFAULT true;
