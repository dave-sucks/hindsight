/**
 * load-account-risk.ts — gather what the sizing lines need for one account:
 * equity, every open position with its floor and its bet, open risk, and the
 * regime. The floor is the stock's own (its tightest protective sale on its
 * triggers, computeLadderHealth), never Position.stopLoss: that copy was saved at
 * the buy and drifts (NVDA's said $236 while its sale was at $148; expert
 * review 4.1). Server-only (Prisma, Alpaca, Finnhub). Fail-open: any piece that
 * can't be read comes back null and its line is simply not written — sizing
 * info never blocks a trade.
 */

import { prisma } from "@/lib/prisma";
import { getAccount, getLatestPrices, type AlpacaCredentials } from "@/lib/alpaca";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { computeRegime, type RegimeReading } from "@/lib/agent/regime";
import { openRisk, type OpenRisk, type RiskHolding } from "@/lib/agent/portfolio-risk";
import { computeLadderHealth } from "@/lib/agent/ladder-health";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { PortfolioSnapshot } from "@/lib/portfolio/snapshot";

export interface AccountRisk {
  equity: number | null;
  holdings: RiskHolding[];
  open: OpenRisk | null;
  regime: RegimeReading | null;
}

export async function loadAccountRisk(opts: {
  accountId: string | null | undefined;
  environment: string;
  creds?: AlpacaCredentials;
  /** The portfolio snapshot, when the caller has one: its value is the equity and its prices the prices. */
  snapshot?: PortfolioSnapshot;
}): Promise<AccountRisk> {
  const empty: AccountRisk = { equity: null, holdings: [], open: null, regime: null };
  if (!opts.accountId) return empty;

  const { snapshot } = opts;
  const [account, positions] = await Promise.all([
    snapshot ? null : getAccount(opts.creds).catch(() => null),
    prisma.position.findMany({
      where: { accountId: opts.accountId, environment: opts.environment, status: "OPEN" },
      select: { analystId: true, symbol: true, direction: true, quantity: true, avgCost: true, peakPrice: true },
    }),
  ]);
  const equity = snapshot ? snapshot.value : account ? parseFloat(account.equity) : null;

  const symbols = Array.from(new Set(positions.map((p) => p.symbol)));
  const [prices, snapshots, theses] = await Promise.all([
    snapshot
      ? Object.fromEntries(snapshot.holdings.filter((h) => h.price != null).map((h) => [h.ticker, h.price!]))
      : symbols.length ? getLatestPrices(symbols, opts.creds).catch(() => ({}) as Record<string, number>) : Promise.resolve({} as Record<string, number>),
    loadIndicatorSnapshots(["SPY"]).catch(() => new Map()),
    symbols.length
      ? prisma.thesis
          .findMany({
            where: { accountId: opts.accountId, ticker: { in: symbols }, status: "HOLDING" },
            select: { ticker: true, triggers: true, bet: true, researchRun: { select: { agentConfigId: true } } },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);
  // Each holding's own triggers: its analyst's HOLDING thesis, else any HOLDING thesis on the ticker.
  const thesisOf = new Map<string, { ladder: Trigger[]; bet: string | null }>();
  for (const t of theses ?? []) {
    const row = { ladder: (Array.isArray(t.triggers) ? t.triggers : []) as unknown as Trigger[], bet: t.bet ?? null };
    thesisOf.set(`${t.researchRun?.agentConfigId ?? ""}:${t.ticker}`, row);
    if (!thesisOf.has(t.ticker)) thesisOf.set(t.ticker, row);
  }

  const holdings: RiskHolding[] = positions.map((p) => {
    const price = prices[p.symbol.toUpperCase()] ?? p.avgCost;
    const thesis = thesisOf.get(`${p.analystId ?? ""}:${p.symbol}`) ?? thesisOf.get(p.symbol);
    const ladder = thesis?.ladder ?? [];
    const floor = computeLadderHealth({ direction: p.direction, avgCost: p.avgCost, currentPrice: price, peakPrice: p.peakPrice, triggers: ladder, now: new Date() })?.floor ?? null;
    return {
      symbol: p.symbol,
      direction: p.direction,
      qty: p.quantity,
      price,
      // The stock's own floor: its tightest protective sale on its triggers.
      stop: floor?.price ?? null,
      bet: thesis?.bet ?? null,
    };
  });

  const regime = computeRegime(snapshots.get("SPY") ?? null);

  return {
    equity,
    holdings,
    open: equity != null ? openRisk(holdings, equity) : null,
    regime,
  };
}
