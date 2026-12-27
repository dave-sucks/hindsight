import { NextResponse } from "next/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadHealth } from "@/lib/performance/facts";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Every run and refusal on the book the app is set to, one row each, for the Performance page's Health tab. Read-only. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  try {
    return NextResponse.json(await loadHealth({ accountId, environment: await getCurrentEnvironment() }));
  } catch (err) {
    console.error("[performance] health load failed:", err);
    return NextResponse.json({ error: "Couldn't load the numbers." }, { status: 500 });
  }
}
