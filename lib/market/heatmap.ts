/**
 * The Market page's heatmap (expert review 1.14-11): the S&P 500 as boxes,
 * each sized by its weight in the index (its market value), grouped under
 * its saved GICS sector and industry, colored by the day's move; our
 * holdings and watches marked. "Ours" is the same map of what we hold,
 * each sized by its share of the account. The funds board (1.14-10) goes
 * above it. A screen only: no agent reads it.
 *
 * Where each part comes from, one place each: the names and weights from
 * SPY's daily file (`loadSp500Weights`); the place from the stock's saved
 * classification (`getStockGics`), "Not classified yet" until it has one;
 * the day's move from one batched snapshot (`getLiveQuotes`, no Finnhub
 * behind it: hundreds of symbols would spend the minute the trigger check
 * and the rest of the app share).
 */
import type { FundsBoard } from "@/lib/market-data/funds-board";
import type { StockGics } from "@/lib/universe/stock-gics";

export const NOT_CLASSIFIED = "Not classified yet";

export type Ours = "held" | "watched" | null;

export interface HeatStock {
  ticker: string;
  name: string;
  /** The box's size: its weight in the S&P 500 (%) on the S&P map, its share of the account (%) on ours. */
  size: number;
  /** The day's move in percent; null when the snapshot had no price. */
  dp: number | null;
  ours: Ours;
}

export interface HeatIndustry {
  name: string;
  size: number;
  stocks: HeatStock[];
}

export interface HeatSector {
  name: string;
  size: number;
  /** The sector's move: its stocks' moves weighted by size, over the priced ones. */
  dp: number | null;
  industries: HeatIndustry[];
}

export interface Heatmap {
  /** When the newest price printed (unix seconds); null when nothing was priced. */
  pricedAt: number | null;
  /** The S&P 500 by sector and industry; null when SPY's file couldn't be read. */
  index: HeatSector[] | null;
  /** What we hold, by sector and industry, each sized by its share of the account. */
  ours: HeatSector[];
  /** The stocks we watch that are not in the S&P 500: not on the map, named instead. */
  watchedOffMap: string[];
  board: FundsBoard | null;
  /** Symbols the snapshot had no price for. */
  unpriced: string[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Stocks → sectors → industries, each level largest first. Pure. */
export function groupByPlace(stocks: (HeatStock & { gics: StockGics | undefined })[]): HeatSector[] {
  const sectors = new Map<string, Map<string, HeatStock[]>>();
  for (const { gics, ...s } of stocks) {
    if (!(s.size > 0)) continue;
    const sector = gics?.place.sector.name ?? NOT_CLASSIFIED;
    const industry = gics?.place.industry.name ?? NOT_CLASSIFIED;
    const bySector = sectors.get(sector) ?? new Map<string, HeatStock[]>();
    sectors.set(sector, bySector);
    bySector.set(industry, [...(bySector.get(industry) ?? []), s]);
  }
  const bySize = <T extends { size: number }>(a: T, b: T) => b.size - a.size;
  return [...sectors.entries()]
    .map(([name, industries]) => {
      const inds: HeatIndustry[] = [...industries.entries()]
        .map(([iname, list]) => ({ name: iname, size: sum(list.map((s) => s.size)), stocks: [...list].sort(bySize) }))
        .sort(bySize);
      const all = inds.flatMap((i) => i.stocks);
      const priced = all.filter((s) => s.dp != null);
      const pricedSize = sum(priced.map((s) => s.size));
      return {
        name,
        size: sum(inds.map((i) => i.size)),
        dp: pricedSize > 0 ? sum(priced.map((s) => s.size * s.dp!)) / pricedSize : null,
        industries: inds,
      };
    })
    .sort(bySize);
}

export interface HeatmapInputs {
  index: { ticker: string; name: string; weight: number }[] | null;
  /** Open positions: shares, and the average cost to value one with no price. */
  held: { ticker: string; qty: number; avgCost: number }[];
  watched: string[];
  gics: Map<string, StockGics>;
  names: Map<string, string>;
  quotes: Record<string, { quote: { c: number; t: number; dp: number | null } | null }>;
  /** The account's equity; null when the broker couldn't be read (shares are then of the stocks alone). */
  equity: number | null;
  board: FundsBoard | null;
}

/** The map from what was read. Pure. */
export function buildHeatmap(i: HeatmapInputs): Heatmap {
  const heldSet = new Set(i.held.map((h) => h.ticker));
  const watchedSet = new Set(i.watched.filter((t) => !heldSet.has(t)));
  const oursOf = (t: string): Ours => (heldSet.has(t) ? "held" : watchedSet.has(t) ? "watched" : null);
  const dpOf = (t: string) => i.quotes[t]?.quote?.dp ?? null;
  const nameOf = (t: string, fallback?: string) => i.names.get(t) ?? fallback ?? t;

  const index = i.index
    ? groupByPlace(i.index.map((s) => ({ ticker: s.ticker, name: nameOf(s.ticker, s.name), size: s.weight, dp: dpOf(s.ticker), ours: oursOf(s.ticker), gics: i.gics.get(s.ticker) })))
    : null;

  const values = i.held.map((h) => ({ ...h, value: h.qty * (i.quotes[h.ticker]?.quote?.c ?? h.avgCost) }));
  const base = i.equity && i.equity > 0 ? i.equity : sum(values.map((v) => v.value));
  const ours = groupByPlace(
    values.map((h) => ({ ticker: h.ticker, name: nameOf(h.ticker), size: base > 0 ? (h.value / base) * 100 : 0, dp: dpOf(h.ticker), ours: "held" as const, gics: i.gics.get(h.ticker) })),
  );

  const inIndex = new Set((i.index ?? []).map((s) => s.ticker));
  const stamps = Object.values(i.quotes).map((q) => q.quote?.t ?? 0).filter((t) => t > 0);
  return {
    pricedAt: stamps.length ? Math.max(...stamps) : null,
    index,
    ours,
    watchedOffMap: [...watchedSet].filter((t) => !inIndex.has(t)).sort(),
    board: i.board,
    unpriced: Object.entries(i.quotes).filter(([, q]) => !q.quote).map(([t]) => t).sort(),
  };
}

/** Reads everything the map needs for one account and builds it. */
export async function loadHeatmap(args: { accountId: string; userId: string; environment: "PAPER" | "LIVE"; now?: Date }): Promise<Heatmap> {
  const now = args.now ?? new Date();
  const [{ prisma }, { loadSp500Weights }, { getStockGics }, { getLiveQuotes }, { loadFundsBoard }, { resolveAlpacaCredentials }, { getAccount }] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/universe/spdr-holdings"),
    import("@/lib/universe/stock-gics"),
    import("@/lib/market-data/live-quote"),
    import("@/lib/market-data/funds-board"),
    import("@/lib/actions/api-keys.actions"),
    import("@/lib/alpaca"),
  ]);
  const creds = (await resolveAlpacaCredentials(args.userId, args.environment).catch(() => null)) ?? undefined;
  const [index, positions, watches, board, account] = await Promise.all([
    loadSp500Weights(),
    prisma.position.findMany({ where: { accountId: args.accountId, environment: args.environment, status: "OPEN" }, select: { symbol: true, quantity: true, avgCost: true } }),
    // The watches of this environment's analysts only, as the snapshot reads its holdings: a paper analyst's watch isn't the live book's.
    prisma.thesis.findMany({
      where: { status: "WATCHING", researchRun: { agentConfig: { accountId: args.accountId, tradingEnvironment: args.environment } } },
      select: { ticker: true },
      distinct: ["ticker"],
    }),
    loadFundsBoard(now).catch(() => null),
    creds ? getAccount(creds).catch(() => null) : Promise.resolve(null),
  ]);

  const heldBy = new Map<string, { ticker: string; qty: number; avgCost: number }>();
  for (const p of positions) {
    const T = p.symbol.toUpperCase();
    const h = heldBy.get(T);
    heldBy.set(T, h ? { ticker: T, qty: h.qty + p.quantity, avgCost: (h.avgCost * h.qty + p.avgCost * p.quantity) / (h.qty + p.quantity) } : { ticker: T, qty: p.quantity, avgCost: p.avgCost });
  }
  const held = [...heldBy.values()];
  const watched = watches.map((w) => w.ticker.toUpperCase());
  // A watch off the S&P 500 has no box, so it needs no price: it is named instead.
  const tickers = [...new Set([...(index ?? []).map((s) => s.ticker), ...held.map((h) => h.ticker)])];

  const [gics, infos, quotes] = await Promise.all([
    getStockGics(tickers),
    prisma.stockInfo.findMany({ where: { ticker: { in: tickers } }, select: { ticker: true, companyName: true } }),
    getLiveQuotes(tickers, { caller: "other", creds, now, fallback: false }),
  ]);
  const equity = Number(account?.equity);
  return buildHeatmap({
    index,
    held,
    watched,
    gics,
    names: new Map(infos.map((r) => [r.ticker.toUpperCase(), r.companyName])),
    quotes,
    equity: Number.isFinite(equity) && equity > 0 ? equity : null,
    board,
  });
}
