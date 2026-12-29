import { notFound } from "next/navigation";
import { AnalystEditClient } from "@/components/analysts/AnalystEditClient";
import { analystToChange } from "@/lib/analyst-save";
import { getAccountId } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";

type Params = { id: string };

export default async function AnalystEditPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { id } = await params;
  const { message } = await searchParams;

  const user = await getSessionUser();

  if (!user) return notFound();
  const accountId = await getAccountId(user.id);
  if (!accountId) return notFound();

  const analyst = await analystToChange(accountId, id);
  if (!analyst) return notFound();

  return (
    <AnalystEditClient
      analystId={id}
      currentConfig={analyst.currentConfig}
      heldOrWatched={analyst.heldOrWatched}
      initialMessage={message}
    />
  );
}
