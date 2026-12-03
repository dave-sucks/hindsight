/**
 * position-sizing.test.ts — the three plain sizing settings and the one
 * helper the tool gates and the Settings UI both call.
 *
 * The floor half exists because the config was ceilings-only: PEAD Specialist
 * proposed $3,566 against a $14,000 ceiling, and Secular Compounder opened a
 * 1-share $922 LITE position against a $15,000 ceiling. Prose floors in
 * `analystPrompt` were Layer 3 doing Layer 1's job.
 */
import { buyRiskCut, positionBand, positionTotalCap, DEFAULT_POSITION_CAP, secondHalfSize } from "./position-sizing";
import { getSetup, SETUPS } from "@/lib/agent/knowledge/setups";

describe("positionBand — smallest trade to largest trade", () => {
  it("floor and ceiling come straight from the two settings", () => {
    expect(positionBand({ minPositionSize: 7000, maxPositionSize: 14000 })).toEqual({
      floor: 7000,
      ceiling: 14000,
      floorClampedByCeiling: false,
      ceilingIsTotal: false,
    });
  });

  it("no smallest trade configured → floor 0", () => {
    expect(positionBand({ maxPositionSize: 5000 }).floor).toBe(0);
    expect(positionBand({ minPositionSize: 0, maxPositionSize: 5000 }).floor).toBe(0);
  });

  it("no largest trade configured → ceiling null, floor still enforced", () => {
    const band = positionBand({ minPositionSize: 3000 });
    expect(band.ceiling).toBeNull();
    expect(band.floor).toBe(3000);
    expect(band.floorClampedByCeiling).toBe(false);
  });

  it("a smallest trade above the largest collapses the band instead of deadlocking", () => {
    const band = positionBand({ minPositionSize: 10000, maxPositionSize: 5000 });
    expect(band.ceiling).toBe(5000);
    expect(band.floor).toBe(5000);
    expect(band.floorClampedByCeiling).toBe(true);
  });

  it("the production misses would now be caught", () => {
    expect(3566 < positionBand({ minPositionSize: 7000, maxPositionSize: 14000 }).floor).toBe(true);
    expect(922 < positionBand({ minPositionSize: 10000, maxPositionSize: 15000 }).floor).toBe(true);
  });
});

describe("positionTotalCap — most in one stock", () => {
  it("is the setting when set", () => {
    expect(positionTotalCap({ maxPositionSize: 8000, maxPositionTotal: 16000 })).toBe(16000);
    expect(positionTotalCap({ maxPositionSize: 8000, maxPositionTotal: 12000 })).toBe(12000);
  });

  it("unset → twice the largest trade (what every analyst was backfilled with)", () => {
    expect(positionTotalCap({ maxPositionSize: 2500 })).toBe(5000);
    expect(positionTotalCap({ maxPositionSize: 2500, maxPositionTotal: 0 })).toBe(5000);
  });

  it("nothing configured → twice the default cap (matches place_trade)", () => {
    expect(positionTotalCap({})).toBe(DEFAULT_POSITION_CAP * 2);
  });

  it("the add gate compares (cost basis + add) against it", () => {
    const cap = positionTotalCap({ maxPositionSize: 2500, maxPositionTotal: 5000 });
    expect(4000 + 900 > cap).toBe(false); // $4,900 add allowed
    expect(4000 + 1500 > cap).toBe(true); // $5,500 add rejected
  });
});

describe("entrySizeForConviction — the analyst's band, placed by conviction (DAV-237)", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { entrySizeForConviction, positionBand } = require("./position-sizing");
  const catalyst = positionBand({ minPositionSize: 5_000, maxPositionSize: 8_000 });

  it("MEDIUM and LOW buy the smallest trade", () => {
    expect(entrySizeForConviction({ conviction: "MEDIUM", band: catalyst })).toBe(5_000);
    expect(entrySizeForConviction({ conviction: "LOW", band: catalyst })).toBe(5_000);
    expect(entrySizeForConviction({ conviction: null, band: catalyst })).toBe(5_000);
  });

  it("HIGH buys the largest trade", () => {
    expect(entrySizeForConviction({ conviction: "HIGH", band: catalyst })).toBe(8_000);
  });

  it("no floor configured → the smallest trade is the ceiling; nothing configured → the default cap", () => {
    const noFloor = positionBand({ minPositionSize: 0, maxPositionSize: 6_000 });
    expect(entrySizeForConviction({ conviction: "MEDIUM", band: noFloor })).toBe(6_000);
    const bare = positionBand({});
    expect(entrySizeForConviction({ conviction: "MEDIUM", band: bare })).toBe(5_000);
  });
});

describe("sizeByRisk — shares from the stop distance (DAV-251)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { sizeByRisk, positionBand } = require("./position-sizing");
  const band = positionBand({ minPositionSize: 5_000, maxPositionSize: 16_000 });

  it("a HIGH buy with a 14% stop on a $100k book at 1% risk is ~$7.1k, not the $16k maximum", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 100, stop: 86, band });
    // 1% = $1,000 at risk ÷ $14 a share = 71 shares.
    expect(r.shares).toBe(71);
    expect(r.notional).toBe(7_100);
    expect(r.clampedBy).toBeNull();
    expect(r.riskDollars).toBe(994);
    expect(r.line).toContain("at high conviction = $1,000 at risk, over $14.00 to the stop.");
  });

  it("the MU case: ~$16k over a 14% stop becomes a ~$7k position at MEDIUM", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "MEDIUM", entry: 1000, stop: 860, band });
    expect(r.shares).toBe(5);
    expect(r.notional).toBe(5_000);
    expect(r.riskDollars).toBe(700);
  });

  it("a tight stop buys more shares, capped at the largest trade", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 100, stop: 98, band });
    // $1,000 ÷ $2 = 500 shares ($50k) → capped at $16k.
    expect(r.formulaNotional).toBe(50_000);
    expect(r.clampedBy).toBe("LARGEST_TRADE");
    expect(r.notional).toBe(16_000);
    expect(r.line).toContain("capped at this analyst's largest trade. Risk alone said 500 shares ($50,000)");
  });

  it("a wide stop stays at the risk rule's size under the smallest trade, and the line says so (expert review 4.1)", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "LOW", entry: 100, stop: 60, band });
    // $500 ÷ $40 = 12 shares ($1,200): under the $5,000 smallest trade, and it stays.
    expect(r.clampedBy).toBeNull();
    expect(r.underSmallest).toBe(true);
    expect(r.shares).toBe(12);
    expect(r.notional).toBe(1_200);
    expect(r.riskDollars).toBe(480);
    expect(r.line).toBe(
      "12 shares, $1,200, sized by risk: 1% of the $100,000 account × 0.5 for low conviction = $500 at risk, over $40.00 to the stop. " +
        "That is under this analyst's smallest trade ($5,000); the risk per trade decides the size.",
    );
  });

  // No smallest trade here, so the halving isn't hidden by the floor clamp.
  const open = positionBand({ minPositionSize: 0, maxPositionSize: 16_000 });

  it("a binary catalyst halves the risk", () => {
    const normal = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open });
    const binary = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, binary: true });
    expect(binary.shares).toBe(normal.shares / 2);
    expect(binary.line).toContain("× 0.5 for an all-or-nothing event");
  });

  it("a gap buy risks half until our own show an edge, and the line says why; a pre-catalyst buy is halved once (expert review 1.7-10)", () => {
    const normal = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open });
    const gap = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, setup: getSetup("EPISODIC_PIVOT") });
    expect(gap.shares).toBe(normal.shares / 2);
    expect(gap.line).toContain("× 0.5 for a gap buy, until 20 of our own beat the market");
    const event = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, binary: true, setup: getSetup("PRE_CATALYST") });
    expect(event.shares).toBe(normal.shares / 2);
    expect(event.line).toContain("× 0.5 for an all-or-nothing event");
    expect(buyRiskCut({ binary: true, setup: getSetup("EPISODIC_PIVOT") })).toEqual({ mult: 0.5, words: " × 0.5 for an all-or-nothing event" });
    expect(buyRiskCut({ setup: getSetup("MA_PULLBACK") })).toEqual({ mult: 1, words: "" });
  });

  it("a cautious market and a risk-off one each halve the size, and the line names which (expert review 4.1)", () => {
    const on = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, regime: "RISK_ON" });
    const caution = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, regime: "CAUTION" });
    const off = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 50, stop: 40, band: open, regime: "RISK_OFF" });
    expect(caution.shares).toBe(on.shares / 2);
    expect(off.shares).toBe(on.shares / 2);
    expect(on.line).not.toContain("market");
    expect(caution.line).toContain("× 0.5 for a cautious market");
    expect(off.line).toContain("× 0.5 for a risk-off market");
  });

  it("shorts measure the stop above entry", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: 1, conviction: "HIGH", entry: 100, stop: 110, band, direction: "SHORT" });
    expect(r.shares).toBe(100);
  });

  it("no usable stop distance → null (the caller falls back and says so)", () => {
    expect(sizeByRisk({ equity: 100_000, entry: 100, stop: 100, band })).toBeNull();
    expect(sizeByRisk({ equity: 100_000, entry: 100, stop: 105, band })).toBeNull();
    expect(sizeByRisk({ equity: 0, entry: 100, stop: 90, band })).toBeNull();
  });

  it("no riskPct → the 1% default; unknown conviction → MEDIUM", () => {
    const r = sizeByRisk({ equity: 100_000, riskPct: null, conviction: "WHATEVER", entry: 100, stop: 90, band });
    expect(r.line).toContain("1% of the $100,000 account × 0.75 for whatever conviction");
  });
});

// Expert review 1.5: the second half is the filled first buy's dollars, held to the same halvings and the largest trade.
describe("secondHalfSize — the compounder's second half", () => {
  const first = { intent: "OPEN", filledQty: 30, filledPrice: 280.33 };
  const at = (over: Partial<Parameters<typeof secondHalfSize>[0]> = {}) => secondHalfSize({ orders: [first], binary: false, regime: "RISK_ON", ceiling: 10000, ...over });
  it("is the $8,409.90 CEG's first buy cost", () => {
    expect(at()?.notional).toBe(8409.9);
  });
  it("halves in a cautious or risk-off market and into a binary event, and both together", () => {
    expect(at({ regime: "CAUTION" })?.notional).toBe(4204.95);
    expect(at({ regime: "RISK_OFF" })?.notional).toBe(4204.95);
    expect(at({ regime: "RISK_OFF" })?.line).toContain("× 0.5 for a risk-off market");
    expect(at({ binary: true })?.notional).toBe(4204.95);
    expect(at({ regime: "CAUTION", binary: true })?.notional).toBe(2102.48);
  });
  it("never goes over the largest trade", () => {
    const capped = at({ ceiling: 5000 });
    expect(capped?.notional).toBe(5000);
    expect(capped?.line).toContain("capped at this analyst's largest trade");
  });
  it("is null once the holding has a filled add, or with no readable first buy", () => {
    expect(at({ orders: [first, { intent: "ADD", filledQty: 9, filledPrice: 265.46 }] })).toBeNull();
    expect(at({ orders: [] })).toBeNull();
    expect(at({ orders: [{ intent: "OPEN", filledQty: null, filledPrice: 280.33 }] })).toBeNull();
  });
  it("only the compounder buys this way", () => {
    expect(SETUPS.filter((s) => s.addSize === "SAME_AS_FIRST").map((s) => s.id)).toEqual(["COMPOUNDER_ACCUMULATION"]);
  });
});
