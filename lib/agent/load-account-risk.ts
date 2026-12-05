/**
 * load-account-risk.ts — gather what the sizing lines need for one account:
 * equity, every open position with its floor and its GICS place, open risk, and the
 * regime. The floor is the stock's own (its tightest protective sale on its
 * triggers, holdingFloor), never a copy saved on the position: that copy was saved at
 * the buy and drifted (NVDA's said $236 while its sale was at $148; expert
 * review 4.1). Server-only (Prisma, Alpaca, Finnhub). Fail-open: any piece that
 * can't be read comes back null and its line is simply not written — sizing
 * info never blocks a trade.
 */

import { prisma } from "@/lib/prisma";
import { getAccount, getLatestPrices, type AlpacaCredentials } from "@/lib/alpaca";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { computeRegime, type RegimeReading } from "@/lib/agent/regime";
import { openRisk, type OpenRisk, type RiskHolding } from "@/lib/agent/portfolio-risk";
import { holdingFloor, loadHoldingTheses } from "@/lib/trading/holding-floor";
import { getStockGics } from "@/lib/universe/stock-gics";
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
  const [prices, snapshots, thesisOf, gics] = await Promise.all([
    snapshot
      ? Object.fromEntries(snapshot.holdings.filter((h) => h.price != null).map((h) => [h.ticker, h.price!]))
      : symbols.length ? getLatestPrices(symbols, opts.creds).catch(() => ({}) as Record<string, number>) : Promise.resolve({} as Record<string, number>),
    loadIndicatorSnapshots(["SPY"]).catch(() => new Map()),
    // Each holding's own triggers: its analyst's HOLDING thesis, else any HOLDING thesis on the ticker.
    loadHoldingTheses(opts.accountId, symbols).catch(() => () => null),
    // Each holding's saved GICS place, for the industry and sector shares (expert review 1.14-4).
    getStockGics(symbols).catch(() => new Map<string, never>()),
  ]);

  const holdings: RiskHolding[] = positions.map((p) => {
    const price = prices[p.symbol.toUpperCase()] ?? p.avgCost;
    const thesis = thesisOf(p.analystId, p.symbol);
    return {
      symbol: p.symbol,
      direction: p.direction,
      qty: p.quantity,
      price,
      // The stock's own floor: its tightest protective sale on its triggers.
      stop: thesis ? holdingFloor({ direction: p.direction, avgCost: p.avgCost, price, peakPrice: p.peakPrice, triggers: thesis.triggers }) : null,
      gics: gics.get(p.symbol.toUpperCase())?.place.subIndustry.code ?? null,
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
