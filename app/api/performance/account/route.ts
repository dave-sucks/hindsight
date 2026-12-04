import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadAccountFigure, type AccountLoad } from "@/lib/performance/account";

export const dynamic = "force-dynamic";

/** The account's value less the money put in, on the book the app is set to, for the Performance page's Trading tab. Its own load: it waits on the broker, and the trades don't. Read-only. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  return NextResponse.json({ account: await loadAccountFigure({ accountId, environment: await getCurrentEnvironment() }) } satisfies AccountLoad);
}
