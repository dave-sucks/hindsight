/**
 * The funds board (expert review 1.14-10): each sector's SPDR and each
 * industry fund in the GICS table, ranked by its 3-month return against the
 * S&P's. A desk's group board: where the money has gone, in the same words as
 * the rest of the app. The agents' text is the industry funds alone (the
 * sectors are the market numbers' line); the market heat map reads it all. Review 1.9d measured group strength: over 1 to 3 months
 * the strongest fifth of groups beat the average stock, and at a sharp turn
 * it reversed. A fact to weigh, never a rule.
 *
 * The numbers are the 06:30 chart snapshot's (`TickerIndicators`: each fund's
 * 3-month relative return, M3 sessions), which keeps every fund in the
 * table (MARKET_FUNDS, market-numbers.ts). Pure but for the two loaders.
 */
import { GICS_FUNDS, type GicsFundRow } from "@/lib/universe/gics";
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

export const FUNDS_BOARD_HEADING = "### Industries against the S&P";

/**
 * The board as an agent reads it: each industry fund, best to worst. The
 * sector funds over 3 months are the market numbers' line and the stock's
 * industry is on its line in the stock table, so neither is written here
 * (ER-150: a fact is sent once a run).
 */
export function fundsBoardText(board: FundsBoard): string {
  const sectors = new Set(GICS_FUNDS.filter((f) => f.level === "sector").map((f) => f.fund));
  const missing = board.missing.filter((f) => !sectors.has(f));
  return [
    FUNDS_BOARD_HEADING,
    `Each industry fund, by its 3-month return minus the S&P's, in points, best to worst, as of the close on ${day(board.asOf)}.`,
    ...board.rows.filter((r) => !sectors.has(r.fund)).map((r) => `- ${r.name} (${r.fund}, ${r.level}) ${points(r.vsSpy)}`),
    ...(missing.length ? [`Not in the morning chart snapshot: ${missing.join(", ")}.`] : []),
  ].join("\n");
}

/** The board from the morning snapshot. Throws when it can't be read. */
export async function loadFundsBoard(now: Date): Promise<FundsBoard | null> {
  const { loadIndicatorSnapshots } = await import("@/lib/market-data/load-indicators");
  return fundsBoardOf(await loadIndicatorSnapshots(GICS_FUNDS.map((f) => f.fund), now));
}
