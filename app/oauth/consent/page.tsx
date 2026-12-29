import Link from "next/link";
import { redirect } from "next/navigation";
import HindsightLogo from "@/components/HindsightLogo";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { getSessionUser } from "@/lib/auth/session";
import { readAsked } from "@/lib/mcp/consent";
import { ConsentForm } from "./consent-form";

/** Where Supabase sends a member when an outside app (ChatGPT, Claude) asks to use Hindsight's tools. */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string | string[] }> }) {
  const { authorization_id } = await searchParams;
  const authorizationId = typeof authorization_id === "string" ? authorization_id : "";

  const user = await getSessionUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`)}`);

  const accountId = await getAccountId(user.id);
  const [asked, role, environment] = await Promise.all([
    readAsked(authorizationId, { userId: user.id, accountId }),
    accountId ? getUserRole(user.id, accountId) : null,
    getCurrentEnvironment(),
  ]);
  if (asked.is === "back") redirect(asked.url);

  return (
    <main className="flex min-h-screen flex-col bg-background max-w-md mx-auto px-8 py-12">
      <Link href="/" className="mb-10 flex items-center gap-2.5">
        <HindsightLogo className="size-6 text-brand" />
        <span className="text-xl font-bold text-foreground tracking-tight">Hindsight</span>
      </Link>

      {asked.is === "ask" ? (
        <ConsentForm app={asked.app} signedInAs={user.email ?? null} mayApprove={role === "OWNER" || role === "EDITOR"} environment={environment} />
      ) : (
        <Alert>
          <AlertTitle>{asked.is === "restart" ? "Connect once more" : "This request has expired"}</AlertTitle>
          <AlertDescription>
            {asked.is === "restart"
              ? "This app was disconnected in Hindsight, so its old approval has just been cleared. Go back to the app and connect again: this time you will be asked."
              : "Go back to the app and connect again."}
          </AlertDescription>
        </Alert>
      )}
    </main>
  );
}
