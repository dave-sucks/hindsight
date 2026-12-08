/**
 * GET /api/earnings?date=YYYY-MM-DD
 *
 * One day's reporters with the numbers, plus counts for the week around
 * it — the data behind the /earnings page. Live from the vendor on every
 * request (cached 5 minutes upstream); nothing stored. Scoped to the
 * requesting user's book so our names sort first and each row knows which
 * analysts already cover it.
 */

import { NextResponse } from "next/server";
import { getAccountId } from "@/lib/auth/account";
import { getEarningsDay } from "@/lib/market-data/earnings-calendar";
import { getBookCoverage } from "@/lib/actions/book-coverage";
import { getSessionUser } from "@/lib/auth/session";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });

  const url = new URL(req.url);
  const date = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
  if (!DAY.test(date)) return NextResponse.json({ error: "Bad date" }, { status: 400 });

  // The book: every held or watched name, with the analysts on it.
  const coveredBy = await getBookCoverage(accountId);

  const view = await getEarningsDay({ date, coveredBy });
  return NextResponse.json(view);
}
