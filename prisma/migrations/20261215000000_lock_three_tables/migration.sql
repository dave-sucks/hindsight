-- Every public table is RLS-locked; these three were created without it. Prisma connects as
-- the owner and bypasses RLS; the anon key must see nothing.
ALTER TABLE "DiscoveryAgentSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DiscoveryPick" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CompanyPeriod" ENABLE ROW LEVEL SECURITY;
