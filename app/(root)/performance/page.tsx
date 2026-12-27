import PerformancePage, { type Tab } from "@/components/performance/PerformancePage";
import { getAccountId } from "@/lib/auth/account";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";

const TABS: readonly Tab[] = ["trading", "agent-work", "health"];

/** The page's analyst filter lists the account's analysts; everything else loads in the tab that shows it. `?tab=agent-work` opens a tab. */
export default async function Performance({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const asked = await searchParams;
  const user = await getSessionUser();
  const accountId = user ? await getAccountId(user.id) : null;
  const analysts = accountId
    ? await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  return <PerformancePage analysts={analysts} initialTab={TABS.find((t) => t === asked.tab)} />;
}
