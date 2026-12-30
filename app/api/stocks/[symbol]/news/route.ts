/**
 * GET /api/stocks/:symbol/news
 *
 * One company's news over the last 30 days, read live from Alpaca: the same stories the agents' get_news reads.
 * Nothing stored. Feeds the News tab on the sheet, the trade page and the stock page.
 */

import { NextResponse } from "next/server";
import { readNews } from "@/lib/agent/tools/get-news";
import { getSessionUser } from "@/lib/auth/session";
import type { NewsResponse } from "@/lib/types/thesis-sheet";

const DAYS = 30;
const STORIES = 50;

export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!/^[A-Za-z.\-]{1,10}$/.test(symbol)) return NextResponse.json({ error: "Bad symbol" }, { status: 400 });
  const ticker = symbol.toUpperCase();
  const now = new Date();
  const read = await readNews([ticker], new Date(now.getTime() - DAYS * 86_400_000), now, STORIES);
  const stories = (read?.get(ticker) ?? []).map((h) => ({ ...h, at: h.at.toISOString() }));
  return NextResponse.json({ days: DAYS, stories, unread: read === null } satisfies NewsResponse);
}
