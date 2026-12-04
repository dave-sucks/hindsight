import PerformancePage from "@/components/performance/PerformancePage";
import { getAccountId } from "@/lib/auth/account";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

/** The page's one filter lists the account's analysts; everything else loads in the tab that shows it. */
export default async function Performance() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const accountId = user ? await getAccountId(user.id) : null;
  const analysts = accountId
    ? await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    : [];
  return <PerformancePage analysts={analysts} />;
}
