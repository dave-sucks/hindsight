/**
 * The funds board (expert review 1.14-10): each sector's SPDR and each
 * industry fund in the GICS table, ranked by its 3-month return against the
 * S&P's, with the stocks we hold or watch in each. A desk's group board: where
 * the money has gone, in the same words as the rest of the app, and whether
 * we own any of it. Review 1.9d measured group strength: over 1 to 3 months
 * the strongest fifth of groups beat the average stock, and at a sharp turn
 * it reversed. A fact to weigh, never a rule.
 *
 * The numbers are the 06:30 chart snapshot's (`TickerIndicators`: each fund's
 * 3-month relative return, M3 sessions), which keeps every fund in the
 * table (MARKET_FUNDS, market-numbers.ts). Pure but for the two loaders.
 */
import { GICS_FUNDS, gicsPlace, type GicsFundRow } from "@/lib/universe/gics";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

export interface FundOver3M {
  symbol: string;
  /** The fund's 3-month return minus the S&P's, in points. */
  vsSpy: number;
}

/** The given funds over 3 months against the S&P, best to worst, from their snapshots. Null when none was read. */
export function fundsOver3MOf(
  snaps: Map<string, IndicatorSnapshot> | null | undefined,
  symbols: readonly string[],
): { asOf: string; funds: FundOver3M[] } | null {
  if (!snaps) return null;
  let asOf = "";
  const ranked: FundOver3M[] = [];
  for (const symbol of symbols) {
    const s = snaps.get(symbol);
    const v = s?.rsVsSpy?.["3M"];
    if (!s || v == null) continue;
    ranked.push({ symbol, vsSpy: v });
    if (s.asOf > asOf) asOf = s.asOf;
  }
  return ranked.length ? { asOf, funds: ranked.sort((a, b) => b.vsSpy - a.vsSpy) } : null;
}

export interface FundsBoard {
  /** The close the numbers are as of (YYYY-MM-DD). */
  asOf: string;
  rows: (GicsFundRow & { vsSpy: number })[];
  /** Funds in the table with no 3-month number in the snapshot. */
  missing: string[];
}

/** The board from the snapshots: every fund in the table that was read, best to worst. */
export function fundsBoardOf(snaps: Map<string, IndicatorSnapshot> | null | undefined): FundsBoard | null {
  const read = fundsOver3MOf(snaps, GICS_FUNDS.map((f) => f.fund));
  if (!read) return null;
  const bySymbol = new Map(GICS_FUNDS.map((f) => [f.fund, f]));
  const have = new Set(read.funds.map((f) => f.symbol));
  return {
    asOf: read.asOf,
    rows: read.funds.map((f) => ({ ...bySymbol.get(f.symbol)!, vsSpy: f.vsSpy })),
    missing: GICS_FUNDS.map((f) => f.fund).filter((s) => !have.has(s)),
  };
}

const day = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
const points = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

export const FUNDS_BOARD_HEADING = "## Sectors and industries against the S&P";

/**
 * The board as an agent reads it. `ours` is each stock we hold or watch with
 * its saved GICS sub-industry (null: not classified yet); null when ours
 * couldn't be read, which is said. A stock is named under every fund that
 * tracks a level of its place: its sector's SPDR and its industry's fund.
 */
export function fundsBoardText(board: FundsBoard, ours: Map<string, string | null> | null): string {
  const under = new Map<string, string[]>();
  const unclassified: string[] = [];
  for (const [ticker, code] of [...(ours ?? new Map<string, string | null>())].sort(([a], [b]) => a.localeCompare(b))) {
    const place = gicsPlace(code);
    if (!place) {
      unclassified.push(ticker);
      continue;
    }
    for (const n of [place.sector, place.industryGroup, place.industry, place.subIndustry]) {
      if (n.fund) under.set(n.fund, [...(under.get(n.fund) ?? []), ticker]);
    }
  }
  return [
    FUNDS_BOARD_HEADING,
    `Each sector's SPDR fund and each industry fund, by its 3-month return minus the S&P's, in points, best to worst, as of the close on ${day(board.asOf)}. After each, the stocks we hold or watch in it.`,
    ...board.rows.map((r) => `- ${r.name} (${r.fund}, ${r.level}) ${points(r.vsSpy)}${under.get(r.fund)?.length ? `: ${under.get(r.fund)!.join(", ")}` : ""}`),
    ...(ours === null ? ["Which of our stocks are in each couldn't be read this run."] : []),
    ...(unclassified.length ? [`Not classified yet, so on no line: ${unclassified.join(", ")}.`] : []),
    ...(board.missing.length ? [`Not in the morning chart snapshot: ${board.missing.join(", ")}.`] : []),
  ].join("\n");
}

/** The board from the morning snapshot. Throws when it can't be read. */
export async function loadFundsBoard(now: Date): Promise<FundsBoard | null> {
  const { loadIndicatorSnapshots } = await import("@/lib/market-data/load-indicators");
  return fundsBoardOf(await loadIndicatorSnapshots(GICS_FUNDS.map((f) => f.fund), now));
}

/** Each ticker's saved GICS sub-industry, null where it has none. */
export async function ourPlaces(tickers: readonly string[]): Promise<Map<string, string | null>> {
  const { getStockGics } = await import("@/lib/universe/stock-gics");
  const saved = await getStockGics(tickers);
  return new Map(tickers.map((t) => [t.toUpperCase(), saved.get(t.toUpperCase())?.place.subIndustry.code ?? null]));
}
