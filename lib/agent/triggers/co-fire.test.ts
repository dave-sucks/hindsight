/**
 * co-fire.test.ts — the fires on one stock in one check are one run
 * (2026-12-01). Replayed from MU 2026-09-14 09:35 ET (the $969 stop and the
 * 8% trail in the same minute, two runs: DAV-254) and NVDA 2026-11-18 09:30
 * ET (two report triggers in the same minute, two runs, two answers).
 */
import { collapseFires, type CoFired } from "./co-fire";

const MU = "thesis-mu";
const mk = (triggerId: string, action: string, sentence: string, extra: { thesisId?: string; auto?: boolean } = {}): {
  thesisId: string; triggerId: string; action: string; ticker: string; sentence: string; auto?: boolean; coFired?: CoFired[];
} => ({
  thesisId: extra.thesisId ?? MU,
  triggerId,
  action,
  ticker: "MU",
  sentence,
  ...(extra.auto ? { auto: true } : {}),
});

describe("collapseFires", () => {
  it("MU 09-14: the stop and the trail fold into one event carrying the other", () => {
    const out = collapseFires([mk("stop-969", "EXIT", "Sell if below $969"), mk("trail-8", "EXIT", "Sell if down 8% from the high since we bought")]);
    expect(out).toHaveLength(1);
    expect(out[0].triggerId).toBe("stop-969");
    expect(out[0].coFired).toEqual([{ triggerId: "trail-8", sentence: "Sell if down 8% from the high since we bought", action: "EXIT" }]);
  });

  it("NVDA 11-18: two reviews on one stock are one run", () => {
    const out = collapseFires([mk("rep-a", "REVIEW", "Review if within 1 trading day after the report's first trading day"), mk("rep-b", "REVIEW", "Review if within 1 trading day after the report's first trading day")]);
    expect(out).toHaveLength(1);
    expect(out[0].coFired?.map((c) => c.triggerId)).toEqual(["rep-b"]);
  });

  it("every fire a run answers on one stock is one run, led by the one that moves the most money", () => {
    const out = collapseFires([
      mk("rev", "REVIEW", "Review if up 10% from what we paid"),
      mk("add", "ADD", "Add if up 7% from yesterday's close"),
      mk("trim", "TRIM", "Trim if above $1,100"),
      mk("stop", "EXIT", "Sell if below $969"),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].triggerId).toBe("stop");
    expect(out[0].coFired?.map((c) => [c.triggerId, c.action])).toEqual([["trim", "TRIM"], ["add", "ADD"], ["rev", "REVIEW"]]);
  });

  it("an Auto fire makes its own trade, before the run on its stock; Auto twins still make one trade", () => {
    const out = collapseFires([
      mk("rev", "REVIEW", "Review if a filing lands"),
      mk("floor", "EXIT", "Sell if below $969", { auto: true }),
      mk("trail", "EXIT", "Sell if down 8% from the high since we bought", { auto: true }),
    ]);
    expect(out.map((e) => [e.triggerId, !!e.auto])).toEqual([["floor", true], ["rev", false]]);
    expect(out[0].coFired?.map((c) => c.triggerId)).toEqual(["trail"]);
  });

  it("fires on different theses never fold", () => {
    const out = collapseFires([mk("a", "EXIT", "Sell if below $969", { thesisId: "t1" }), mk("b", "EXIT", "Sell if below $969", { thesisId: "t2" })]);
    expect(out).toHaveLength(2);
    expect(out[0].coFired).toBeUndefined();
  });
});
