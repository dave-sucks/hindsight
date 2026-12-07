import PerformancePage from "@/components/performance/PerformancePage";
import { getAccountId } from "@/lib/auth/account";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/session";

/** The page's one filter lists the account's analysts; everything else loads in the tab that shows it. */
export default async function Performance() {
  const user = await getSessionUser();
  const accountId = user ? await getAccountId(user.id) : null;
  const analysts = accountId
    ? await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  return <PerformancePage analysts={analysts} />;
}
