import { Suspense } from "react";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StockPageTabs } from "@/components/stocks/StockPageTabs";
import { NoThesis } from "@/components/stocks/NoThesis";
import { WatchlistDropdown } from "@/components/stocks/WatchlistDropdown";
import { PinButton } from "@/components/stocks/PinButton";
import { TradeButton } from "@/components/trade/TradeButton";
import { PositionCard } from "@/components/stocks/PositionCard";
import { RangeBar } from "@/components/stocks/RangeBar";
import { Fundamentals } from "@/components/stocks/Fundamentals";
import { EarningsCard } from "@/components/domain/earnings-card";
import { AnalystCards } from "@/components/domain/analyst-consensus";
import { StockFilingsSection } from "@/components/filings/StockFilingsSection";
import { StockIdentityHeader } from "@/components/domain/stock-identity-header";
import { ThesisHeader } from "@/components/domain/thesis-header";
import { ThesisPageBody } from "@/components/trades/ThesisPageBody";
import { thesisSheetStateSelect } from "@/lib/agent/thesis-sheet-state";
import { agentWatchDays } from "@/lib/agent/triggers/agent-watch";
import {
  getNews,
  getStockProfile,
  getStockQuote,
  getStockMetrics,
  getStockCandles,
} from "@/lib/actions/finnhub.actions";
import { getAnalystCoverageData } from "@/lib/actions/analyst-coverage";
import { getStockInfo } from "@/lib/actions/stock-info";
import { getStockGics } from "@/lib/universe/stock-gics";
import { getWatchlistStatusForSymbol } from "@/lib/actions/watchlist.actions";
import { getEarningsForSymbol } from "@/lib/market-data/earnings-calendar";
import { fillFacts } from "@/lib/stocks/stock-history";
import { positionCosts, soldPct } from "@/lib/trading/sale-result";
import { rangeBars, keyStats, companyFactRows, fundamentals } from "@/lib/stocks/stock-stats";
import { prisma } from "@/lib/prisma";
import { getAccountId } from "@/lib/auth/account";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import type { EarningsResponse } from "@/lib/types/thesis-sheet";
import { thesisToShow } from "@/lib/thesis-status";
import { ExternalLink } from "lucide-react";
import { getSessionUser } from "@/lib/auth/session";

// ─── Helpers ────────────────────────────────────────────────────────────────

/** The details-card label every sidebar and research block uses. */
type MarketNewsArticle = { headline: string; source: string; datetime: number; url: string };

async function NewsRows({ symbol }: { symbol: string }) {
  let news: MarketNewsArticle[] = [];
  try {
    news = await getNews([symbol]);
  } catch {
    news = [];
  }
  if (news.length === 0) {
    return <p className="text-sm text-muted-foreground">No recent news found for {symbol}.</p>;
  }
  return (
    <Card className="p-1 gap-1">
      {news.map((article, i) => (
        <a
          key={i}
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-start justify-between gap-3 rounded-md p-2 hover:bg-muted/70 transition-colors"
        >
          <span className="min-w-0">
            <span className="block text-sm leading-snug line-clamp-2">{article.headline}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">
              {article.source} ·{" "}
              {new Date(article.datetime * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </span>
          </span>
          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0 mt-1" />
        </a>
      ))}
    </Card>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

interface Props {
  params: Promise<{ symbol: string }>;
}

export default async function StockDetailPage({ params }: Props) {
  const { symbol } = await params;
  const upperSymbol = symbol.toUpperCase();

  const user = await getSessionUser();
  const accountId = user ? await getAccountId(user.id) : null;
  // Paper and live inventories never mix: the page shows the environment the switcher is on.
  const environment = await getCurrentEnvironment();

  const [identity, profile, quote, metrics, candles, coverage, earnings, positions, theses, watchlistStatus, savedGics] =
    await Promise.all([
      getStockInfo(upperSymbol),
      getStockProfile(upperSymbol),
      getStockQuote(upperSymbol),
      getStockMetrics(upperSymbol),
      getStockCandles(upperSymbol, 365),
      getAnalystCoverageData(upperSymbol).catch(() => null),
      getEarningsForSymbol(upperSymbol).catch(() => null),
      accountId
        ? prisma.position.findMany({
            where: { accountId, symbol: upperSymbol, environment },
            orderBy: { openedAt: "desc" },
            take: 50,
            select: {
              id: true,
              direction: true,
              status: true,
              outcome: true,
              avgCost: true,
              closePrice: true,
              realizedPnl: true,
              quantity: true,
              openedAt: true,
              closedAt: true,
              closeReason: true,
              analyst: { select: { id: true, name: true } },
              decisions: { take: 1, select: { thesisId: true } },
              orders: {
                select: { id: true, side: true, intent: true, status: true, quantity: true, filledQty: true, filledPrice: true, filledAt: true, createdAt: true, rationale: true, closeReason: true, proposedPrice: true },
              },
            },
          })
        : Promise.resolve([]),
      accountId
        ? prisma.thesis.findMany({
            where: { accountId, ticker: upperSymbol },
            orderBy: { createdAt: "desc" },
            take: 100,
            select: {
              ...thesisSheetStateSelect,
              createdAt: true,
              researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } },
            },
          })
        : Promise.resolve([]),
      accountId ? getWatchlistStatusForSymbol(upperSymbol) : Promise.resolve([]),
      getStockGics([upperSymbol]).then((m) => m.get(upperSymbol) ?? null).catch(() => null),
    ]);

  const price = quote?.c ?? null;
  const marketCap = profile?.marketCap
    ? profile.marketCap * 1_000_000
    : metrics?.["marketCapitalization"]
      ? metrics["marketCapitalization"] * 1_000_000
      : null;

  // Each sold position's percent, of all it bought (soldPct): the Transactions tab and the position card say the same.
  const paid = await positionCosts(prisma, positions.map((p) => p.id)).catch(() => new Map<string, number>());
  const pctOf = (p: (typeof positions)[number]) => soldPct(p, paid.get(p.id));

  // Every order on the stock, across every position and analyst: the Transactions tab and the dialog a row opens.
  const transactions = fillFacts(
    positions.map((p) => ({
      id: p.id,
      direction: p.direction,
      status: p.status,
      avgCost: Number(p.avgCost),
      quantity: Number(p.quantity),
      realizedPnl: p.realizedPnl != null ? Number(p.realizedPnl) : null,
      realizedPnlPct: pctOf(p),
      closePrice: p.closePrice != null ? Number(p.closePrice) : null,
      closeReason: p.closeReason,
      openedAt: p.openedAt,
      closedAt: p.closedAt,
      analyst: p.analyst,
      thesisId: p.decisions[0]?.thesisId ?? null,
      orders: p.orders.map((o) => ({ ...o, quantity: Number(o.quantity), filledQty: o.filledQty != null ? Number(o.filledQty) : null, filledPrice: o.filledPrice != null ? Number(o.filledPrice) : null, proposedPrice: o.proposedPrice != null ? Number(o.proposedPrice) : null })),
    })),
  );

  // Shares exist only from fills: a buy withdrawn, declined or expired never held any, and one
  // approved but not filled holds none yet (DOCU, 2026-12-04: a withdrawn buy read as a holding).
  const filled = (p: (typeof positions)[number]) => p.orders.some((o) => o.status === "FILLED");
  const traded = positions.filter((p) => p.status !== "CANCELLED");
  // The open position, for the chart's entry line.
  const open = positions.find((p) => p.status === "OPEN" && filled(p)) ?? null;

  // The live thesis, else the newest as history (thesisToShow). A stock never
  // researched shows the company, the street and Hindsight's history.
  const thesis = thesisToShow(theses);

  const news = (
    <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg" />}>
      <NewsRows symbol={upperSymbol} />
    </Suspense>
  );

  // A stock with no thesis: the Overview's block under the company line (the
  // owner, 2026-11-05), where the price sits today and over the year. With a
  // thesis the Company tab draws the same bars from the sheet's quote.
  const overviewStats = (
    <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
      {rangeBars(quote, metrics).map((r) => (
        <RangeBar key={r.label} {...r} />
      ))}
    </div>
  );

  // The Fundamentals tab: six key stats beside the company's facts, then
  // the rest in tabs. The filings are under them only for a stock with no
  // thesis: with one they are on the Company tab, one list (the owner, 2026-12-04).
  const nextReport = (earnings as EarningsResponse | null)?.next?.reportDate ?? null;
  // No reply, or a calendar that didn't load: the next report is not available, not "none".
  const calendarFailed = !earnings || (earnings as EarningsResponse).calendarFailed === true;
  const financials = (withFilings: boolean) => (
    <Fundamentals
      ticker={upperSymbol}
      keyStats={keyStats(metrics, marketCap)}
      data={fundamentals(metrics, marketCap)}
      facts={companyFactRows(profile, identity.exchange, nextReport, savedGics?.place.industry.name ?? null, calendarFailed)}
      filings={withFilings ? <StockFilingsSection symbol={upperSymbol} /> : undefined}
    />
  );

  // No thesis: the trades we made in it, Wall Street and the earnings
  // record.
  const sidebar = (
    <>
      {traded.length > 0 ? (
        <PositionCard
          price={price}
          trades={traded.map((p) => ({
            id: p.id,
            direction: p.direction,
            // An approved buy that has not filled holds nothing yet: it reads as pending, never "Holding".
            status: p.status === "OPEN" && !filled(p) ? "PENDING" : p.status,
            outcome: p.outcome,
            avgCost: Number(p.avgCost),
            closePrice: p.closePrice != null ? Number(p.closePrice) : null,
            realizedPnl: p.realizedPnl != null ? Number(p.realizedPnl) : null,
            realizedPnlPct: pctOf(p),
            quantity: Number(p.quantity),
            closeReason: p.closeReason,
            openedAt: p.openedAt.toISOString(),
            closedAt: p.closedAt ? p.closedAt.toISOString() : null,
          }))}
        />
      ) : null}
      <AnalystCards coverage={coverage} currentPrice={price} />
      {earnings ? <EarningsCard data={earnings as unknown as EarningsResponse} streetEps={coverage?.eps?.nextQuarter ?? null} /> : null}
    </>
  );

  return (
    <div data-surface="paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <LiveRefresh />
        {/* The same header the trade page and the sheet render: with a
            thesis, its status and conviction beside the name. href={null}:
            we're already on the stock page. */}
        <div className="mb-3">
          {thesis ? (
            <ThesisHeader
              ticker={upperSymbol}
              status={thesis.status}
              agentWatchDays={agentWatchDays(thesis.triggers)}
              retiredReason={thesis.retiredReason}
              analystId={thesis.researchRun?.agentConfigId ?? null}
              thesisId={thesis.id}
              extraActions={<WatchlistDropdown symbol={upperSymbol} analysts={watchlistStatus} />}
            />
          ) : (
            <StockIdentityHeader
              ticker={upperSymbol}
              displayName={identity.companyName}
              exchange={identity.exchange}
              href={null}
              actions={
                <>
                  <TradeButton ticker={upperSymbol} />
                  <PinButton ticker={upperSymbol} />
                  <WatchlistDropdown symbol={upperSymbol} analysts={watchlistStatus} />
                </>
              }
            />
          )}
        </div>

        {thesis ? (
          // The thesis's tabs as the sheet and the trade page have them
          // (the owner, 2026-12-04: each tab the same everywhere), every
          // trade on the stock under Transactions, and the stock's own
          // Fundamentals and News after.
          <ThesisPageBody
            thesisId={thesis.id}
            ticker={upperSymbol}
            displayName={identity.companyName}
            stockHref={null}
            transactions={transactions}
            moreTabs={[
              { label: "Fundamentals", content: financials(false) },
              { label: "News", content: news },
            ]}
          />
        ) : (
          <StockPageTabs
            overview={{
              ticker: upperSymbol,
              candles,
              price,
              dayChange: quote?.d ?? null,
              dayChangePct: quote?.dp ?? null,
              held: open
                ? { avgCost: Number(open.avgCost), openedAt: open.openedAt.toISOString(), direction: open.direction === "SHORT" ? "SHORT" : "LONG" }
                : null,
            }}
            overviewStats={overviewStats}
            transactions={transactions}
            held={open ? { shares: Number(open.quantity), avgCost: Number(open.avgCost) } : null}
            thesis={<NoThesis ticker={upperSymbol} analysts={watchlistStatus} />}
            financials={financials(true)}
            news={news}
            sidebar={sidebar}
          />
        )}
      </div>
    </div>
  );
}
