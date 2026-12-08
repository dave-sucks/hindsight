import { NextResponse } from "next/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadTheses } from "@/lib/performance/theses";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Every stock each analyst researched on the book the app is set to, one row each, for the Performance page's Theses tab. Read-only. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });
  try {
    return NextResponse.json(await loadTheses({ accountId, environment: await getCurrentEnvironment() }));
  } catch (err) {
    console.error("[performance] theses load failed:", err);
    return NextResponse.json({ error: "Couldn't load the research." }, { status: 500 });
  }
}
