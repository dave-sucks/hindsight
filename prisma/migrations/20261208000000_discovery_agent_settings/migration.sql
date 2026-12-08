-- Expert review 5.9-9 and 5.9-12: each discovery agent's switch (Off,
-- Trial, On), its limit and the analysts it feeds, the owner's; and every
-- stock a discovery run picked, sent or not, to be graded later.
CREATE TYPE "DiscoveryMode" AS ENUM ('OFF', 'TRIAL', 'ON');

CREATE TABLE "DiscoveryAgentSetting" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "mode" "DiscoveryMode" NOT NULL DEFAULT 'OFF',
    "sendsPerRun" INTEGER NOT NULL DEFAULT 3,
    "analystIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscoveryAgentSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DiscoveryAgentSetting_accountId_agent_key" ON "DiscoveryAgentSetting"("accountId", "agent");

CREATE TABLE "DiscoveryPick" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "analystId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "mode" "DiscoveryMode" NOT NULL,
    "brief" TEXT NOT NULL,
    "writerRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscoveryPick_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DiscoveryPick_accountId_agent_createdAt_idx" ON "DiscoveryPick"("accountId", "agent", "createdAt");
CREATE INDEX "DiscoveryPick_runId_idx" ON "DiscoveryPick"("runId");
