-- Risk per trade goes (expert review F4, the owner's yes, Dec 7, 2026). It
-- sized buys until Dec 4 (g-sizing-ways) and was on no Settings screen since;
-- its one reader, the floor check, now measures a floor against the analyst's
-- widest stop ("Stop when buying", autoStopPct) from what we paid.
ALTER TABLE "AgentConfig" DROP COLUMN "riskPct";
