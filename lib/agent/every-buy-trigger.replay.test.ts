/**
 * A watch can carry more than one buy trigger (a playbook writes two), and
 * the row reads every one. ACN's watch, as stored on 2026-12-01: its first
 * buy (a close above the $271.76 pivot on 1.5x volume) has never fired; its
 * second (within 2% of the 50-day average) fired that morning. The line
 * "its buy fired and this analyst is full" read only the first buy, so on a
 * full analyst it would have said nothing.
 */
import { buildResolvedEnvelope } from "./resolved-thesis";
import { buyBlockedByFull, lastBuyFire, type AnalystCapacity } from "./capacity";
import { parseTriggersResilient } from "./triggers/schema";
import type { Trigger } from "./triggers/types";

const ACN_TRIGGERS = [
  { id: "db81bf82-4bcd-a41b-5170-bbcc461237bd", action: "ENTER", fireMode: "ASK_NOW", predicate: { match: "all", conditions: [{ is: "above", value: 271.76, watch: "price" }, { value: 1.5, watch: "volume" }] } },
  { id: "50f8bcdb-f49c-ed8f-2327-82da1eb6f927", action: "ENTER", fireMode: "ASK_NOW", predicate: { is: "near", value: 2, watch: "move", variable: "sma50" }, lastFiredAt: "2026-12-01T15:07:12.310Z", falseAtCloseAt: "2026-11-24T21:20:07.701Z" },
  { id: "12ca69fd-6263-45af-98f4-eb39b3f174ac", action: "REVIEW", fireMode: "NEXT_MORNING", predicate: { value: 30, watch: "repeat" } },
  { id: "359625ec-f61e-49f6-82b8-0add351bb62b", action: "STOP_WATCHING", fireMode: "ASK_NOW", predicate: { is: "below", value: 118.15, watch: "price", settings: { close: true } } },
];

// The Secular Compounder holds 4 of its 10; full is the case the line is for.
const FULL: AnalystCapacity = { open: 10, max: 10, held: ["CEG", "GEV", "MU", "NVDA"] };
const NOW = new Date("2026-12-01T16:00:00Z");

describe("ACN's second buy fired; the first never had", () => {
  it("the newest fire is the second buy's", () => {
    expect(lastBuyFire(ACN_TRIGGERS)).toBe("2026-12-01T15:07:12.310Z");
  });

  it("on a full analyst the row says the buy fired", () => {
    const b = buyBlockedByFull({ ticker: "ACN", status: "WATCHING", enterLastFiredAt: lastBuyFire(ACN_TRIGGERS) }, FULL, NOW);
    expect(b?.text).toBe("$ACN's buy fired 2026-12-01 and this analyst is full (10 of 10: $CEG, $GEV, $MU, $NVDA).");
  });
});

describe("the resolver reads every buy", () => {
  const thesis = (triggers: unknown[]) => ({
    id: "t", ticker: "ACN", status: "WATCHING", direction: "LONG", triggers, catalystDate: null,
    createdAt: new Date("2026-11-20T00:00:00Z"), parsedTriggers: parseTriggersResilient(triggers).triggers as Trigger[],
  });
  // A buy above the pivot and a buy on a pullback: at $200 only the second holds.
  const twoBuys = [
    { id: "b1", action: "ENTER", source: "AGENT", rationale: "A breakout above the pivot.", predicate: { is: "above", value: 271.76, watch: "price" } },
    { id: "b2", action: "ENTER", source: "AGENT", rationale: "A pullback to the rising average.", predicate: { is: "below", value: 220, watch: "price" } },
  ];

  it("a stock whose second buy holds at the price is a buy now", () => {
    const r = buildResolvedEnvelope({ thesis: thesis(twoBuys), currentPrice: 200, now: NOW });
    expect(r.actionability).toBe("ENTER_NOW");
  });

  it("with neither holding it waits for its trigger", () => {
    const r = buildResolvedEnvelope({ thesis: thesis(twoBuys), currentPrice: 240, now: NOW });
    expect(r.actionability).toBe("WAIT_FOR_TRIGGER");
  });
});
