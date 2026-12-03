/**
 * expectation.ts — what a buy expects (expert review 2.4): the price its
 * playbook expects it to reach (`Setup.expectation`, a chart key), in about how
 * many trading days, and the floor where it is wrong.
 *
 * A buy's is priced when it is proposed (place_trade) from the chart its floor
 * comes from, and kept on the buy's Order; the holding's row reads it with how
 * far along it is. A watch's is priced from today's chart each time its row is
 * read, as if bought at its buy line. Numbers only: the row writes the words
 * (lib/agent/row-for-model.ts). A playbook with no expectation has none.
 */
import { buyAverageOf, fillValue, playbookFloor } from "@/lib/agent/knowledge/playbooks";
import type { Setup } from "@/lib/agent/knowledge/setups";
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
  tradingDays: number;
  /** Where it is wrong: the buy's floor; null when none could be priced. */
  floor: number | null;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** A buy's expectation at its price and floor, on the chart; null when its playbook names none. Pure. */
export function priceExpectation(p: { setup: Setup; from: number; floor: number | null; chart: PriceStructure | null }): Expectation | null {
  const e = p.setup.expectation;
  if (!e) return null;
  const to = fillValue(e.to, { chart: p.chart, buy: p.from, sale: p.floor });
  return { setupId: p.setup.id, from: cents(p.from), to: to != null && to > p.from ? cents(to) : null, tradingDays: e.tradingDays, floor: p.floor != null ? cents(p.floor) : null };
}

/** A watch's expectation if bought at `buy`: the playbook's floor priced as the buy would get it (playbookFloor), then the expectation. */
export function watchExpectation(p: { setup: Setup; buy: number; chart: PriceStructure | null; templates: Template[] | null }): Expectation | null {
  if (!p.setup.expectation) return null;
  const atr = p.chart?.atr14?.dollars ?? null;
  const floor = playbookFloor({ setup: p.setup, entry: p.buy, chart: p.chart, atr: atr != null ? cents(atr) : null, buyAverage: buyAverageOf(p.templates) });
  return priceExpectation({ setup: p.setup, from: p.buy, floor: "price" in floor ? floor.price : null, chart: p.chart });
}

/** Narrow a saved Order.expectation; null when it isn't one. */
export function parseExpectation(raw: unknown): Expectation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Partial<Expectation>;
  if (typeof e.setupId !== "string" || typeof e.from !== "number" || typeof e.tradingDays !== "number") return null;
  return { setupId: e.setupId, from: e.from, to: typeof e.to === "number" ? e.to : null, tradingDays: e.tradingDays, floor: typeof e.floor === "number" ? e.floor : null };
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
