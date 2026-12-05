/**
 * GET /api/market/heatmap
 *
 * The Market page's map (expert review 1.14-11): the S&P 500 by GICS sector
 * and industry with the day's move, what we hold sized by its share of the
 * account, and the funds board. Live; nothing stored. lib/market/heatmap.ts.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { loadHeatmap } from "@/lib/market/heatmap";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });

  try {
    const environment = await getCurrentEnvironment();
    return NextResponse.json(await loadHeatmap({ accountId, userId: user.id, environment }));
  } catch (err) {
    console.error("[market/heatmap]", err);
    return NextResponse.json({ error: "The map couldn't be read" }, { status: 500 });
  }
}
