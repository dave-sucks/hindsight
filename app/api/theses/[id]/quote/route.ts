/**
 * GET /api/theses/:id/quote
 *
 * The LIVE layer for a thesis — everything that depends on the current price:
 * the quote (price + day change), position PnL math, the `resolved`
 * actionability envelope, the work flag and the situations. The envelope,
 * the flag and the situations come from lib/agent/stock-facts.ts, the
 * function get_theses calls, so the sheet shows what the morning read shows.
 * All of it needs a live price, so it lives here rather than in the durable
 * dossier (/api/theses/:id), which is pure DB and gates the sheet's first paint.
 * Also where the price sits today and over the year (`ranges`, the Company
 * tab's bars on every surface; the 52-week ends are Finnhub's metrics, cached).
 *
 * The sheet fires this in parallel with the dossier: the dossier paints the
 * body in ~50ms; this refines the price header, the position PnL, and the
 * Trade-Structure "Status" cell whenever Finnhub resolves. Also the mini-card
 * carousel's live-price source. Scoped to the requesting user.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { getStockMetrics, getStockProfile, getStockQuote } from "@/lib/actions/finnhub.actions";
import { getStockInfo } from "@/lib/actions/stock-info";
import { getStockGics, gicsChip } from "@/lib/universe/stock-gics";
import { rangeBars } from "@/lib/stocks/stock-stats";
import { getAccountId } from "@/lib/auth/account";
import { loadStockFacts } from "@/lib/agent/stock-facts";
import { situationLabels } from "@/lib/agent/situations";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { watchExpectationAtLine, type Expectation } from "@/lib/agent/expectation";
import { lineContext } from "@/lib/agent/stock-table-load";
import { newestStreetRows } from "@/lib/market-data/street-consensus-store";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { FALLBACK_STOP_PCT, loadAutoStopFor } from "@/lib/trading/auto-stop";
import { playbookExpects } from "@/lib/thesis/playbook-expects";

type StockFacts = Awaited<ReturnType<typeof loadStockFacts>>;

/**
 * The line under the playbook's name: what the buy expects (a holding, kept
 * on its order) or would expect at the watch's buy line, priced the way
 * get_theses prices the stock's row, in the owner's words
 * (lib/thesis/playbook-expects.ts). Null on a playbook that expects nothing.
 */
async function expectsLine(
  thesis: { id: string; ticker: string; status: string; direction: string | null; setupId: string | null; catalystDate: Date | null; researchRun: { agentConfigId: string | null } | null },
  facts: StockFacts,
  accountId: string,
  price: number | null,
): Promise<string | null> {
  if (thesis.status !== "HOLDING" && thesis.status !== "WATCHING" && thesis.status !== "PROMOTED") return null;
  const setup = thesis.setupId ? getSetup(thesis.setupId, facts.setupOverrides) : undefined;
  if (!setup?.expectation) return null;
  let expectation: Expectation | "no buy" | null;
  if (thesis.status === "HOLDING") expectation = facts.load.expectations.get(thesis.id) ?? null;
  else {
    const [street, playbookOf] = await Promise.all([
      newestStreetRows([thesis.ticker]).then((m) => m.get(thesis.ticker.toUpperCase()) ?? null).catch(() => null),
      loadPlaybooks(accountId),
    ]);
    expectation = await watchExpectationAtLine({
      setup,
      ladder: facts.load.ladders.get(thesis.id) ?? [],
      x: lineContext(thesis, facts.load, street),
      price,
      chart: () => loadFillChart(thesis.ticker),
      templates: playbookOf ? playbookOf(setup.id) : null,
      widestPct: () => loadAutoStopFor({ analystId: thesis.researchRun?.agentConfigId, accountId }).then((a) => a.pct).catch(() => FALLBACK_STOP_PCT),
      event: thesis.catalystDate,
    });
  }
  const pos = facts.load.positions.get(thesis.id) ?? null;
  return playbookExpects({ status: thesis.status, setupId: thesis.setupId, expectation, position: pos ? { avgCost: pos.avgCost, openedAt: pos.openedAt } : null, price, now: new Date() });
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const accountId = await getAccountId(user.id);
  if (!accountId) return NextResponse.json({ error: "No account" }, { status: 403 });

  // The thesis columns the stock's facts read (stock-facts.ts `FactsRow`),
  // and its analyst's slot count.
  const thesis = await prisma.thesis.findFirst({
    where: { id, accountId },
    select: {
      id: true,
      ticker: true,
      status: true,
      direction: true,
      triggers: true,
      catalystDate: true,
      createdAt: true,
      setupId: true,
      researchRun: {
        select: {
          agentConfigId: true,
          agentConfig: { select: { maxOpenPositions: true } },
        },
      },
    },
  });
  if (!thesis) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const analyst = thesis.researchRun?.agentConfig ?? null;

  // The live quote and the StockInfo cache identity. Quote failure is
  // non-fatal — the sheet just omits the price line + PnL.
  const [liveQuote, identity, profile, metrics, gics] = await Promise.all([
    getStockQuote(thesis.ticker).catch(() => null),
    getStockInfo(thesis.ticker),
    getStockProfile(thesis.ticker).catch(() => null),
    getStockMetrics(thesis.ticker).catch(() => null),
    getStockGics([thesis.ticker]).catch(() => new Map()),
  ]);

  const currentPrice =
    liveQuote && Number.isFinite(liveQuote.c) && liveQuote.c > 0
      ? liveQuote.c
      : null;
  const dayChange =
    liveQuote && Number.isFinite(liveQuote.d) ? liveQuote.d : null;
  const dayChangePct =
    liveQuote && Number.isFinite(liveQuote.dp) ? liveQuote.dp : null;

  // The stock's facts, from the function get_theses calls, on the price
  // above. One stock was read, so the analyst's slots are counted from its
  // positions.
  const facts = await loadStockFacts([thesis], {
    userId: user.id,
    analystId: thesis.researchRun?.agentConfigId ?? null,
    accountId,
    prices: currentPrice != null ? { [thesis.ticker]: { price: currentPrice, t: liveQuote?.t ?? 0, dp: dayChangePct } } : {},
    maxOpenPositions: analyst?.maxOpenPositions ?? null,
    slots: "positions",
  });
  const openPosition = facts.load.positions.get(thesis.id) ?? null;

  // PnL math for held theses — quantity + avgCost from the open Position,
  // currentPrice from the quote. Null when the quote failed or nothing's held.
  let positionPnl: {
    currentPrice: number;
    marketValue: number;
    unrealizedPnl: number;
    unrealizedPnlPct: number | null;
  } | null = null;
  if (currentPrice != null && openPosition) {
    const { quantity: qty, avgCost } = openPosition;
    positionPnl = {
      currentPrice,
      marketValue: currentPrice * qty,
      unrealizedPnl: (currentPrice - avgCost) * qty,
      unrealizedPnlPct:
        avgCost > 0 ? ((currentPrice - avgCost) / avgCost) * 100 : null,
    };
  }

  // The work-list flag is the lead of the stock's list (DAV-304); a stock no
  // longer live has none. The situations are every one the stock is in.
  const sources = facts.sources.get(thesis.id);
  const expects = await expectsLine(thesis, facts, accountId, currentPrice).catch((err) => {
    console.warn("[thesis-quote] the playbook's expectation couldn't be priced:", err);
    return null;
  });
  return NextResponse.json({
    currentPrice,
    dayChange,
    dayChangePct,
    positionPnl,
    companyName: identity.companyName,
    exchange: identity.exchange,
    gics: gicsChip(gics.get(thesis.ticker.toUpperCase())),
    website: profile?.weburl || null,
    resolved: facts.resolved.get(thesis.id) ?? null,
    needsAction: facts.needs.get(thesis.id)?.[0] ?? null,
    situations: sources ? situationLabels(sources) : [],
    ranges: rangeBars(liveQuote, metrics),
    expects,
  });
}
