import PerformancePage, { type Tab } from "@/components/performance/PerformancePage";
import { STATUS_SLICES } from "@/lib/performance/theses-terms";
import { getAccountId } from "@/lib/auth/account";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";

const TABS: readonly Tab[] = ["trading", "agent-work", "health", "theses", "decisions"];

/**
 * The page's one filter lists the account's analysts; everything else loads in the tab that shows it.
 * `?tab=theses&status=passed` opens a tab and the Theses list's slice (the home table's See all).
 */
export default async function Performance({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string }> }) {
  const asked = await searchParams;
  const tab = TABS.find((t) => t === asked.tab);
  const status = STATUS_SLICES.find((s) => s.value === asked.status)?.value;
  const user = await getSessionUser();
  const accountId = user ? await getAccountId(user.id) : null;
  const analysts = accountId
    ? await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  return <PerformancePage analysts={analysts} initialTab={tab} initialStatus={status} />;
}
