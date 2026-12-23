import { NextResponse } from "next/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadDecisions } from "@/lib/performance/decisions";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Every decision made on the book the app is set to, for the Performance page's Decisions tab. Read-only. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  try {
    return NextResponse.json(await loadDecisions({ accountId, environment: await getCurrentEnvironment() }));
  } catch (err) {
    console.error("[performance] decisions load failed:", err);
    return NextResponse.json({ error: "Couldn't load the decisions." }, { status: 500 });
  }
}
