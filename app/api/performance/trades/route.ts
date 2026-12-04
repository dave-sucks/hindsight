import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadTrades } from "@/lib/performance/facts";

export const dynamic = "force-dynamic";

/** Every closed trade on the book the app is set to, one row each, for the Performance page's Trading tab. Read-only. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  try {
    return NextResponse.json(await loadTrades({ accountId, environment: await getCurrentEnvironment() }));
  } catch (err) {
    console.error("[performance] trades load failed:", err);
    return NextResponse.json({ error: "Couldn't load the trades." }, { status: 500 });
  }
}
