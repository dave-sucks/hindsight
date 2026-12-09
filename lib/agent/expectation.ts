/**
 * expectation.ts — what a buy expects (expert review 2.4): the price its
 * playbook expects it to reach (`Setup.expectation`: a chart key, or a % above
 * the buy), by when (about N trading days, or N days before the stock's event
 * date, expert review 1.8), and the floor where it is wrong.
 *
 * A buy's is priced when it is proposed (place_trade) from the chart its floor
 * comes from, and kept on the buy's Order; the holding's row reads it with how
 * far along it is. A watch's is priced from today's chart each time its row is
 * read, as if bought at its buy line. Numbers only: the row writes the words
 * (lib/agent/row-for-model.ts). A playbook with no expectation has none.
 */
import { buyAverageOf, fillValue, playbookFloor } from "@/lib/agent/knowledge/playbooks";
import type { Setup } from "@/lib/agent/knowledge/setups";
import { isTradingDay, tradingDaysBetween } from "@/lib/market-hours";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import { edgeOf, lineStates, type LineContext } from "@/lib/agent/triggers/distance";
import { shapeOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";

export interface Expectation {
  setupId: string;
  /** The price it was priced from: the buy. */
  from: number;
  /** Where the playbook expects it to go; null when the chart had no number for it (no swing high above the buy). */
  to: number | null;
  /** Trading days from the buy to the deadline. */
  tradingDays: number;
  /** The deadline as YYYY-MM-DD, when the playbook sets one off the event date (N days before it). */
  by?: string;
  /** Where it is wrong: the buy's floor; null when none could be priced. */
  floor: number | null;
}

const DAY = 86_400_000;

/**
 * The day a buy's expectation comes due, YYYY-MM-DD: its own date when the playbook set one off the event, else
 * that many trading days after the fill. Pure.
 */
export function expectationDeadline(e: Pick<Expectation, "tradingDays" | "by">, boughtAt: Date): string {
  if (e.by) return e.by;
  let d = new Date(boughtAt.getTime());
  for (let n = 0; n < e.tradingDays; ) {
    d = new Date(d.getTime() + DAY);
    if (isTradingDay(d)) n++;
  }
  return d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/**
 * How much of the expected move a holding has made, in whole %: from what we paid to the expectation's price. Null
 * when the price is not above what we paid. The one rule: the agent's row and the Thesis tab both call it. Pure.
 */
export function shareOfMove(paid: number, to: number, price: number): number | null {
  return to > paid ? Math.floor(((price - paid) / (to - paid)) * 100) : null;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * A buy's expectation at its price and floor, on the chart, bought `at` (now);
 * null when its playbook names none, or counts from an event date the stock
 * doesn't have (or that is already inside the deadline). Pure.
 */
export function priceExpectation(p: { setup: Setup; from: number; floor: number | null; chart: PriceStructure | null; event?: Date | null; at?: Date }): Expectation | null {
  const e = p.setup.words.expects;
  if (!e) return null;
  const to = typeof e.to === "string" ? fillValue(e.to, { chart: p.chart, buy: p.from, sale: p.floor }) : p.from * (1 + e.to.pct / 100);
  let tradingDays: number;
  let by: string | undefined;
  if ("tradingDays" in e.by) tradingDays = e.by.tradingDays;
  else {
    if (!p.event) return null;
    const deadline = new Date(p.event.getTime() - e.by.daysBeforeEvent * DAY);
    tradingDays = tradingDaysBetween(p.at ?? new Date(), deadline);
    if (tradingDays <= 0) return null;
    by = deadline.toISOString().slice(0, 10);
  }
  return {
    setupId: p.setup.id,
    from: cents(p.from),
    to: to != null && to > p.from ? cents(to) : null,
    tradingDays,
    ...(by ? { by } : {}),
    floor: p.floor != null ? cents(p.floor) : null,
  };
}

/** A watch's expectation if bought at `buy`: the playbook's floor priced as the buy would get it (playbookFloor), then the expectation. */
export function watchExpectation(p: { setup: Setup; buy: number; chart: PriceStructure | null; templates: Template[] | null; widestPct: number; event?: Date | null; at?: Date }): Expectation | null {
  if (!p.setup.words.expects) return null;
  const atr = p.chart?.atr14?.dollars ?? null;
  const floor = playbookFloor({ setup: p.setup, entry: p.buy, chart: p.chart, atr: atr != null ? cents(atr) : null, buyAverage: buyAverageOf(p.templates), widestPct: p.widestPct });
  return priceExpectation({ setup: p.setup, from: p.buy, floor: "price" in floor ? floor.price : null, chart: p.chart, event: p.event, at: p.at });
}

/** Narrow a saved Order.expectation; null when it isn't one. */
export function parseExpectation(raw: unknown): Expectation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Partial<Expectation>;
  if (typeof e.setupId !== "string" || typeof e.from !== "number" || typeof e.tradingDays !== "number") return null;
  return {
    setupId: e.setupId,
    from: e.from,
    to: typeof e.to === "number" ? e.to : null,
    tradingDays: e.tradingDays,
    ...(typeof e.by === "string" ? { by: e.by } : {}),
    floor: typeof e.floor === "number" ? e.floor : null,
  };
}

/**
 * The price a watch would be bought at: its first buy trigger's price line,
 * where the trigger check prices it; today's price when the line holds now.
 * Null with no buy trigger, or one with no price line.
 */
export function buyLine(ladder: Trigger[], x: LineContext, price: number | null): number | null {
  for (const t of ladder.filter((r) => r.action === "ENTER")) {
    const shape = shapeOf(t.predicate);
    const states = shape ? lineStates(shape, x) : [];
    if (!states.length) continue;
    if (states.every((l) => l.met)) return price;
    const unmet = states.find((l) => !l.met)!;
    return price != null ? edgeOf(unmet, price) : unmet.low;
  }
  return null;
}
