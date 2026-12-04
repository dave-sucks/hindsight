import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { RANGES, type RangeDays } from "@/lib/performance/agent-work-terms";
import { loadFacts } from "@/lib/performance/facts";

export const dynamic = "force-dynamic";

/** The Performance page's rows for the agents' work and the app's health: ?days=7|30|90 (default 30). Read-only. */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });

  const asked = Number(req.nextUrl.searchParams.get("days"));
  const days: RangeDays = (RANGES as readonly number[]).includes(asked) ? (asked as RangeDays) : 30;
  try {
    return NextResponse.json(await loadFacts({ accountId, days }));
  } catch (err) {
    console.error("[performance] facts load failed:", err);
    return NextResponse.json({ error: "Couldn't load the numbers." }, { status: 500 });
  }
}
