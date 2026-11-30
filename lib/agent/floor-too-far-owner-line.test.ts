/**
 * "Floor too far" is for a floor an analyst left too wide, not one the owner set. CEG and GEV
 * on 2026-11-30 (LIVE, Secular Compounder): the owner moved CEG's sell line to $230 and GEV's
 * to $730 on Nov 27, and that morning both were on the analyst's list as a floor to fix
 * (2.6% and 2.2% of the account below them). The positions and lines are the stored rows;
 * the equity is the account's that morning, to the nearest thousand.
 */
import { computeNeedsAction } from "./needs-action";
import type { Trigger } from "./triggers/types";

const now = new Date("2026-11-30T15:00:00Z");
const equity = 102_000;

function holding(ticker: string, line: Trigger, position: { avgCost: number; quantity: number; peakPrice: number }, price: number) {
  return computeNeedsAction({
    thesis: { id: ticker, direction: "LONG", status: "HOLDING", triggers: [line], createdAt: new Date("2026-08-13T14:00:00Z"), lastReviewedAt: now, ...position },
    latestQuote: { price, changePct: 0 },
    now,
    equity,
  }).map((n) => n.kind);
}

const ceg = { id: "cafcc57b-4b0c-47ee-b2c2-d4cd6e0b942e", action: "EXIT", predicate: { is: "below", value: 230, watch: "price" }, rationale: "The owner's line.", fireMode: "ASK_NOW", source: "PRINCIPAL" } as Trigger;
const gev = { id: "8861139d-9300-438c-9903-0aac1e68cc1b", action: "EXIT", predicate: { is: "below", value: 730, watch: "price" }, rationale: "The owner's line.", fireMode: "ASK_NOW", source: "PRINCIPAL" } as Trigger;
const cegPosition = { avgCost: 282.006094117647, quantity: 51, peakPrice: 308.075 };
const gevPosition = { avgCost: 984.585, quantity: 9, peakPrice: 1050.33 };

describe("a floor the owner set is not a floor to fix", () => {
  it("CEG's $230 and GEV's $730, set by the owner, put neither on the list", () => {
    expect(holding("CEG", ceg, cegPosition, 239.57)).not.toContain("FLOOR_TOO_FAR");
    expect(holding("GEV", gev, gevPosition, 766.48)).not.toContain("FLOOR_TOO_FAR");
  });

  it("the same lines written by an analyst are still flagged", () => {
    expect(holding("CEG", { ...ceg, source: "AGENT" }, cegPosition, 239.57)).toContain("FLOOR_TOO_FAR");
    expect(holding("GEV", { ...gev, source: undefined }, gevPosition, 766.48)).toContain("FLOOR_TOO_FAR");
  });
});
