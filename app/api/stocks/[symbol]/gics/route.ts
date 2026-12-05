/**
 * PUT /api/stocks/:symbol/gics { code }: the owner's pick of a stock's GICS
 * sub-industry, from the stock page's chips (expert review 1.14-3). Saved as
 * his; nothing an agent runs overwrites it.
 */
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccountId } from "@/lib/auth/account";
import { isGicsSubIndustry } from "@/lib/universe/gics";
import { setOwnerGics, gicsChip } from "@/lib/universe/stock-gics";

export async function PUT(req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await getAccountId(user.id))) return NextResponse.json({ error: "No account" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code : null;
  if (!isGicsSubIndustry(code)) {
    return NextResponse.json({ error: "Pick one of the 163 GICS sub-industries." }, { status: 400 });
  }
  const saved = await setOwnerGics(symbol, code);
  return NextResponse.json({ gics: gicsChip(saved) });
}
