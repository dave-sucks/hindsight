/**
 * chart-marks.ts — the stock's trades as circles on its price chart, from
 * the Transactions tab's own list (`fillFacts`, lib/stocks/stock-history.ts):
 * a filled circle where an order filled, at its price; an outlined one where
 * a trade was proposed and never filled, at the price it was proposed at (the
 * day's close when none was kept, before 2026-11-14). One color for every
 * circle: the line is green and orange already. A run of the same proposal with no fill
 * between them (a sale proposed every day) is one circle, at its first
 * proposal in view (`placeMarks`): the call to judge. The words are the
 * hover's: "Bought: 12 shares".
 */
import { endedWord, TRADE_ACTION_WORD, TRADE_DONE_WORD, tradeActionOf, tradeStateOf, type TradeAction } from "@/lib/trade-tag";
import type { FillFacts } from "@/lib/stocks/stock-history";

export interface ChartMark {
  /** When it filled, or when it was proposed (ISO). */
  at: string;
  /** Its price; null when none was kept (the chart puts it on that candle's close). */
  price: number | null;
  side: "buy" | "sell";
  /** It traded. */
  filled: boolean;
  label: string;
  /** The run's later proposals, oldest first: where the circle goes when its first is before the chart's range. */
  later?: Array<{ at: string; price: number | null }>;
}

const BUYING: ReadonlySet<TradeAction> = new Set(["BUY", "ADD", "COVER"]);
const shares = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 4 })} share${n === 1 ? "" : "s"}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });

export function chartMarks(fills: Pick<FillFacts, "side" | "intent" | "status" | "quantity" | "price" | "at" | "direction">[]): ChartMark[] {
  const marks: ChartMark[] = [];
  // The open run of ended proposals on each side: its mark, its count, its last day.
  const runs = new Map<"buy" | "sell", { mark: ChartMark; word: string; first: string; count: number; last: string; later: Array<{ at: string; price: number | null }> }>();
  const closeRun = (side: "buy" | "sell") => {
    const run = runs.get(side);
    if (run && run.count > 1) {
      run.mark.label = `${run.word} proposed ${run.count} times, ${day(run.first)} to ${day(run.last)}`;
      run.mark.later = run.later;
    }
    runs.delete(side);
  };
  for (const f of [...fills].sort((a, b) => a.at.localeCompare(b.at))) {
    const action = tradeActionOf(f.intent, f.side, f.direction);
    if (!action || action === "MOVE") continue;
    const side = BUYING.has(action) ? "buy" : "sell";
    const state = tradeStateOf(f.status);
    if (state === "filled") {
      closeRun("buy");
      closeRun("sell");
      marks.push({ at: f.at, price: f.price, side, filled: true, label: `${TRADE_DONE_WORD[action]}: ${shares(f.quantity)}` });
      continue;
    }
    const word = TRADE_ACTION_WORD[action];
    if (state === "ended") {
      const run = runs.get(side);
      if (run) {
        run.count++;
        run.last = f.at;
        run.later.push({ at: f.at, price: f.price });
        continue;
      }
      const ended = endedWord(f.status);
      const mark: ChartMark = { at: f.at, price: f.price, side, filled: false, label: `${word} proposed: ${shares(f.quantity)}${ended ? `, ${ended}` : ""}` };
      marks.push(mark);
      runs.set(side, { mark, word, first: f.at, count: 1, last: f.at, later: [] });
      continue;
    }
    // Waiting for an answer, or approved and not filled yet: its own circle, which ends its side's run.
    closeRun(side);
    marks.push({ at: f.at, price: f.price, side, filled: false, label: `${word} ${state === "placed" ? "placed" : "proposed"}: ${shares(f.quantity)}` });
  }
  closeRun("buy");
  closeRun("sell");
  return marks;
}

/** A chart point as the price chart draws it: a day ("2026-12-04"), an hour (ISO) or, on 1D, an epoch `x`. */
export type ChartPoint = { date: string; close: number; x?: number };

const etDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/**
 * Each mark on the point it falls in: on daily points the first day on or
 * after its ET day, on timed points the last bar that began by its time.
 * A mark before the first point is dropped, unless it is a run with a later
 * proposal in view: then its circle sits on the first of those. One after the
 * last point sits on it. `key` is the point's axis value (its date, or its `x`
 * on 1D); `y` the price, or the point's close when none was kept.
 */
export function placeMarks<M extends { at: string; price: number | null; later?: Array<{ at: string; price: number | null }> }>(marks: M[], points: ChartPoint[]): Array<M & { key: string | number; y: number }> {
  if (points.length < 2) return [];
  const daily = points[0].x == null && points[0].date.length === 10;
  const timeOf = (p: ChartPoint) => p.x ?? new Date(p.date).getTime();
  const pointOf = (at: string): ChartPoint | undefined => {
    const t = new Date(at).getTime();
    if (!Number.isFinite(t)) return undefined;
    if (daily) {
      const d = etDay(t);
      if (d < points[0].date) return undefined;
      return points.find((p) => p.date >= d) ?? points[points.length - 1];
    }
    let point: ChartPoint | undefined;
    for (const p of points) if (timeOf(p) <= t) point = p;
    return point;
  };
  return marks.flatMap((m) => {
    // The mark, or for a run the first of its proposals inside the range.
    for (const at of [{ at: m.at, price: m.price }, ...(m.later ?? [])]) {
      const point = pointOf(at.at);
      if (point) return [{ ...m, key: point.x ?? point.date, y: at.price ?? point.close }];
    }
    return [];
  });
}
