-- The owner's Twin setting: the paper analyst that is also given this analyst's new theses. Null = none.
ALTER TABLE "AgentConfig" ADD COLUMN "twinAnalystId" TEXT;
ALTER TABLE "AgentConfig" ADD CONSTRAINT "AgentConfig_twinAnalystId_fkey" FOREIGN KEY ("twinAnalystId") REFERENCES "AgentConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;
