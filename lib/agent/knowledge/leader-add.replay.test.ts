/**
 * g-leader-add (Dec 4, 2026): a gap holding adds half on its next new high, the momentum flag's add; the base
 * breakout gets none. On the liquid market 2023–26 the add paid on the gap (130 of 825 buys added, the adds
 * +5.9% on average, the book's return per dollar risked +0.067 → +0.110) and lost on the breakout (436 adds,
 * −0.2%, +0.037 → +0.025). Replayed on FIX: bought 2025-07-28 above its gap day's high at $700.09; the add
 * came on Aug 13, 12 trading days in, through its 20-day high of $720 on 1.51× its 20-day volume.
 */

import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookRefs } from "@/lib/agent/knowledge/playbooks";
import { evaluateTrigger, type EvaluationContext } from "@/lib/agent/triggers/evaluate";
import { sentenceOf, type When } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

const ADD_SENTENCE = "Add if above the 20-day high and on 1.5× normal volume or more and 10 trading days after the buy and up 1% from what we paid";
const addsOf = (id: keyof typeof PLAYBOOK_TEMPLATES) => PLAYBOOK_TEMPLATES[id].filter((t) => t.action === "ADD");

describe("which playbooks add on the next high", () => {
  it("the gap and the momentum flag carry the one add, written at the fill; the base breakout has none", () => {
    expect(addsOf("EPISODIC_PIVOT")).toHaveLength(1);
    expect(addsOf("EPISODIC_PIVOT")[0]).toBe(addsOf("MOMENTUM_FLAG")[0]);
    expect(addsOf("EPISODIC_PIVOT")[0].writtenOn).toBe("FILL");
    expect(addsOf("BASE_BREAKOUT")).toEqual([]);
  });

  it("After the buy puts it on a gap holding by reference, in one sentence", () => {
    const ref = playbookRefs(PLAYBOOK_TEMPLATES.EPISODIC_PIVOT).find((r) => r.template.action === "ADD");
    expect(ref?.ref).toMatch(/^H\d+$/);
    expect(sentenceOf({ id: "t", action: "ADD", predicate: ref!.template.predicate } as unknown as Trigger)).toBe(ADD_SENTENCE);
  });
});

describe("FIX, a gap bought 2025-07-28 at $700.09", () => {
  const add = addsOf("EPISODIC_PIVOT")[0].predicate as unknown as When;
  const BOUGHT = new Date("2025-07-28T14:00:00Z");
  const indicators = { asOf: "2025-08-12", sma: { 20: 700, 50: 640, 150: 560, 200: 520 }, high20: 720, low20: 680, high52w: 720, low52w: 340, volumeAvg20: 438_298, closes: [], rsVsSpy: { "1M": 8, "3M": 20, "6M": 30 }, gaps: [], atr14: 22 } as IndicatorSnapshot;
  // Read at the 16:20 close pass: the day's volume against the 20-day average.
  const at = (day: string, price: number, volume = 662_209): EvaluationContext => ({
    thesis: { createdAt: new Date("2025-07-25T00:00:00Z"), lastReviewedAt: null, direction: "LONG" },
    now: new Date(`${day}T20:20:00Z`),
    session: "CLOSE",
    latestQuote: { price, changePct: 1, stale: false },
    indicators,
    today: { volume },
    position: { avgCost: 700.09, peakPrice: 733, openedAt: BOUGHT },
  });

  it("adds on Aug 13: through the 20-day high on volume, 12 trading days in and above the buy", () => {
    expect(evaluateTrigger(add, at("2025-08-13", 721))).toBe(true);
  });

  it("not before 10 trading days, not on light volume, not under its 20-day high, never below the buy", () => {
    expect(evaluateTrigger(add, at("2025-08-08", 721))).toBe(false); // 9 trading days in
    expect(evaluateTrigger(add, at("2025-08-13", 721, 500_000))).toBe(false); // 1.14×
    expect(evaluateTrigger(add, at("2025-08-13", 715))).toBe(false); // under $720
    const underTheBuy = { ...at("2025-08-13", 721), position: { avgCost: 730, peakPrice: 733, openedAt: BOUGHT } };
    expect(evaluateTrigger(add, underTheBuy)).toBe(false);
  });
});
