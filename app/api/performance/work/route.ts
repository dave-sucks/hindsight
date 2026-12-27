import { NextResponse } from "next/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadWork } from "@/lib/performance/facts";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Every decision, proposal, trigger fire and thesis on the book the app is set to, one row each, for the Performance page's Agent work tab. Read-only. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  try {
    return NextResponse.json(await loadWork({ accountId, environment: await getCurrentEnvironment() }));
  } catch (err) {
    console.error("[performance] work load failed:", err);
    return NextResponse.json({ error: "Couldn't load the numbers." }, { status: 500 });
  }
}
