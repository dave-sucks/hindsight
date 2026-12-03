/**
 * ladder-health.test.ts — the shared ladder-health / UNPROTECTED_GAIN math
 * (Game Plan PR-B; docs/plans/THESIS_GAME_PLAN.md §6 row B).
 */

import {
  computeLadderHealth,
  isLadderEditUpdate,
  DEFAULT_FLOOR_WIDTH_PCT,
} from "./ladder-health";
import type { Trigger } from "./triggers/types";

const NOW = new Date("2026-07-09T12:00:00Z");

function exitBelow(level: number, id = "trig-stop"): Trigger {
  return {
    id,
    predicate: { watch: "price", is: "below", value: level },
    action: "EXIT",
    rationale: "stop",
  };
}

function exitAbove(level: number, id = "trig-cover"): Trigger {
  return {
    id,
    predicate: { watch: "price", is: "above", value: level },
    action: "EXIT",
    rationale: "cover stop",
  };
}

function trailExit(pct: number, id = "trig-trail"): Trigger {
  return {
    id,
    predicate: { watch: "move", is: "below", value: pct, variable: "peak" },
    action: "EXIT",
    rationale: "gain ratchet",
  };
}

const baseLong = {
  direction: "LONG" as string | null,
  lastLadderEditAt: null as Date | null,
  now: NOW,
};

describe("computeLadderHealth — the IONS replay (LONG)", () => {
  // Bought $73.83, day-one floor $65, ran to $86.24 (+16.8%) — the floor
  // locks −12% BELOW entry. Must flag every morning until the floor rises.
  it("flags a +17% position whose only floor is the day-one stop below entry", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 73.83,
      currentPrice: 86.24,
      triggers: [exitBelow(65)],
    })!;
    expect(h.gainPct).toBeCloseTo(16.81, 1);
    expect(h.floor?.price).toBe(65);
    expect(h.flooredGainPct).toBeCloseTo(-11.96, 1);
    expect(h.unprotectedGapPct).toBeCloseTo(28.77, 1);
    expect(h.hasTrail).toBe(false);
    expect(h.isUnprotectedGain).toBe(true);
    expect(h.summary).toContain("UNPROTECTED GAIN");
    expect(h.summary).toContain("BELOW entry");
  });

  it("stops flagging once the floor is raised to lock most of the gain", () => {
    // Same position, floor raised to $78.50 (locks +6.3%): gap 10.5 → still
    // ≥ 6... so raise further to $82 (locks +11.1%, gap 5.7) → protected.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 73.83,
      currentPrice: 86.24,
      triggers: [exitBelow(82)],
    })!;
    expect(h.flooredGainPct).toBeCloseTo(11.07, 1);
    expect(h.unprotectedGapPct).toBeCloseTo(5.74, 1);
    expect(h.isUnprotectedGain).toBe(false);
  });
});

describe("computeLadderHealth — the flag rule (LONG)", () => {
  it("does NOT flag below the minimum gain even with NO floor at all", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 107, // +7% < 8% min
      triggers: [],
    })!;
    expect(h.floor).toBeNull();
    expect(h.flooredGainPct).toBeNull();
    expect(h.unprotectedGapPct).toBeNull();
    expect(h.isUnprotectedGain).toBe(false);
  });

  it("flags a qualifying gain with NO floor (missing floor = −infinity)", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [],
    })!;
    expect(h.floor).toBeNull();
    expect(h.isUnprotectedGain).toBe(true);
    expect(h.summary).toContain("NO FLOOR");
  });

  it("a floor giving back more than the width flags", () => {
    // +12% gain, floor locks +3% → gives back 9, over a trade's 8.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 112,
      triggers: [exitBelow(103)],
    })!;
    expect(h.unprotectedGapPct).toBeCloseTo(9);
    expect(h.isUnprotectedGain).toBe(true);
  });

  it("a floor giving back the width or less does not flag", () => {
    // +12% gain, floor locks +4% → gives back exactly 8: a trade's normal room.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 112,
      triggers: [exitBelow(104)],
    })!;
    expect(h.unprotectedGapPct).toBeCloseTo(8);
    expect(h.isUnprotectedGain).toBe(false);
  });

  it("a compounder gets its playbook's 15% (MU, flagged daily in December at up 10% with its floor locking 3%)", () => {
    // Up 12% with the floor locking 3% gives back 9: over a trade's 8, inside a compounder's 15.
    const mu = { ...baseLong, avgCost: 100, currentPrice: 112, triggers: [exitBelow(103)] };
    expect(computeLadderHealth(mu)!.isUnprotectedGain).toBe(true);
    expect(computeLadderHealth({ ...mu, floorWidthPct: 15 })!.isUnprotectedGain).toBe(false);
    // Up 20% with the floor at cost gives back 20, more than 15: flagged.
    expect(computeLadderHealth({ ...mu, currentPrice: 120, triggers: [exitBelow(100)], floorWidthPct: 15 })!.isUnprotectedGain).toBe(true);
    // Up 12%, under the compounder's 15%, with no floor at all: not this flag (no working floor is the floor-risk flag's).
    expect(computeLadderHealth({ ...mu, currentPrice: 112, triggers: [], floorWidthPct: 15 })!.isUnprotectedGain).toBe(false);
  });

  it("TRIM / REVIEW rungs do NOT count as protection", () => {
    const trim: Trigger = {
      id: "trig-trim",
      predicate: { watch: "price", is: "below", value: 108 },
      action: "TRIM",
      rationale: "partial de-risk",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [trim],
    })!;
    expect(h.floor).toBeNull();
    expect(h.isUnprotectedGain).toBe(true);
  });

  it("the TIGHTEST floor wins (max locked gain across EXIT rungs)", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 120,
      triggers: [exitBelow(90, "trig-old-stop"), exitBelow(112, "trig-new-stop")],
    })!;
    expect(h.floor?.triggerId).toBe("trig-new-stop");
    expect(h.flooredGainPct).toBeCloseTo(12);
    // gain 20 − floored 12 = gap 8, the width: not flagged; the tightest
    // floor is what the gap is measured from.
    expect(h.unprotectedGapPct).toBeCloseTo(8);
    expect(h.isUnprotectedGain).toBe(false);
  });
});

describe("computeLadderHealth — a spent floor is no working floor (expert review 3.5-1)", () => {
  const fired = (t: Trigger, at = "2026-07-08T15:00:00Z"): Trigger => ({ ...t, lastFiredAt: at } as Trigger);

  it("NVDA, Dec 1: the floor fired and the price is still under it", () => {
    const h = computeLadderHealth({ ...baseLong, avgCost: 205, currentPrice: 140, triggers: [fired(exitBelow(148))] })!;
    expect(h.floor?.price).toBe(148); // the declined-sale read still sees it
    expect(h.workingFloor).toBeNull();
    expect(h.spentFloors).toEqual([{ triggerId: "trig-stop", price: 148, label: expect.any(String), firedAt: "2026-07-08T15:00:00Z" }]);
    expect(h.summary).toContain("NO WORKING FLOOR");
  });

  it("a lower floor still under the price is the working one", () => {
    const h = computeLadderHealth({ ...baseLong, avgCost: 205, currentPrice: 140, triggers: [fired(exitBelow(148)), exitBelow(120, "trig-low")] })!;
    expect(h.workingFloor?.triggerId).toBe("trig-low");
    expect(h.spentFloors).toHaveLength(1);
  });

  it("a passed floor that has not fired yet still works (it fires at the next check)", () => {
    const h = computeLadderHealth({ ...baseLong, avgCost: 205, currentPrice: 140, triggers: [exitBelow(148)] })!;
    expect(h.workingFloor?.price).toBe(148);
    expect(h.spentFloors).toEqual([]);
  });

  it("a fired floor the price is back above works again (a close found it false)", () => {
    const h = computeLadderHealth({ ...baseLong, avgCost: 205, currentPrice: 150, triggers: [fired(exitBelow(148))] })!;
    expect(h.workingFloor?.price).toBe(148);
  });
});

describe("computeLadderHealth — trailing floors (LONG)", () => {
  it("a tight trail counts as protection: floor = peak × (1 − pct/100)", () => {
    // peak 120, trail 5% → floor 114 (locks +14); gain +18 → gap 4 → protected.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 118,
      peakPrice: 120,
      triggers: [trailExit(5)],
    })!;
    expect(h.hasTrail).toBe(true);
    expect(h.floor?.isTrail).toBe(true);
    expect(h.floor?.price).toBeCloseTo(114);
    expect(h.flooredGainPct).toBeCloseTo(14);
    expect(h.isUnprotectedGain).toBe(false);
  });

  it("a too-wide trail still flags (trail on ≠ protected)", () => {
    // peak 120, trail 10% → floor 108 (locks +8); gain +18 → gap 10 ≥ 6.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 118,
      peakPrice: 120,
      triggers: [trailExit(10)],
    })!;
    expect(h.hasTrail).toBe(true);
    expect(h.isUnprotectedGain).toBe(true);
  });

  it("falls back to the current price when peakPrice is null", () => {
    // no peak → peak = current 118; trail 5% → floor 112.1 (locks +12.1).
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 118,
      peakPrice: null,
      triggers: [trailExit(5)],
    })!;
    expect(h.floor?.price).toBeCloseTo(112.1);
  });

  it("water-mark-corrects a stale stored peak below the live price", () => {
    // stored peak 110 lags the live 118 → the enforceable trail ratchets off
    // max(peak, current) = 118, not the stale 110.
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 118,
      peakPrice: 110,
      triggers: [trailExit(5)],
    })!;
    expect(h.floor?.price).toBeCloseTo(112.1);
  });
});

describe("computeLadderHealth — predicate composition", () => {
  it("does NOT count a level inside an AND (conditional, not standalone protection)", () => {
    const andExit: Trigger = {
      id: "trig-and",
      predicate: { match: "all", conditions: [{ watch: "price", is: "below", value: 105 }, { watch: "volume", value: 1.5 }] },
      action: "EXIT",
      rationale: "conditional exit",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 112,
      triggers: [andExit],
    })!;
    expect(h.floor).toBeNull();
  });

  it("counts a move-from-entry loss EXIT as a floor at avgCost × (1 − pct/100)", () => {
    const drawdownExit: Trigger = {
      id: "trig-dd",
      predicate: { watch: "move", is: "below", value: 12, variable: "entry" },
      action: "EXIT",
      rationale: "drawdown cut",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 115,
      triggers: [drawdownExit],
    })!;
    expect(h.floor?.price).toBeCloseTo(88);
    expect(h.flooredGainPct).toBeCloseTo(-12);
    expect(h.isUnprotectedGain).toBe(true); // +15 vs −12 floor
  });
});

describe("computeLadderHealth — nearest forward rung", () => {
  it("picks the closest not-yet-matching rung across all actions", () => {
    const add: Trigger = {
      id: "trig-add",
      predicate: { watch: "price", is: "above", value: 120 },
      action: "ADD",
      rationale: "breakout add",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [add, exitBelow(90)],
    })!;
    // +9.1% to the add rung vs −18.2% to the stop → the add is nearest.
    expect(h.nearestRung?.triggerId).toBe("trig-add");
    expect(h.nearestRung?.action).toBe("ADD");
    expect(h.nearestRung?.distancePct).toBeCloseTo(9.09, 1);
  });

  it("excludes already-matching rungs (a price above below the current price)", () => {
    const stale: Trigger = {
      id: "trig-stale",
      predicate: { watch: "price", is: "above", value: 105 },
      action: "ADD",
      rationale: "already crossed",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [stale, exitBelow(95)],
    })!;
    expect(h.nearestRung?.triggerId).toBe("trig-stop");
  });

  it("maps a move-from-entry gain rung to its implied price", () => {
    const milestone: Trigger = {
      id: "trig-up10",
      predicate: { watch: "move", is: "above", value: 10, variable: "entry" },
      action: "REVIEW",
      rationale: "gain checkpoint",
    };
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 105,
      triggers: [milestone],
    })!;
    expect(h.nearestRung?.price).toBeCloseTo(110);
    expect(h.nearestRung?.distancePct).toBeCloseTo(4.76, 1);
  });

  it("returns null when there are no forward price rungs", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [],
    })!;
    expect(h.nearestRung).toBeNull();
  });
});

describe("computeLadderHealth — SHORT (inverted math)", () => {
  const baseShort = { ...baseLong, direction: "SHORT" as string | null };

  it("flags a winning short whose only cover-stop is above entry", () => {
    // Short at 100, price 85 → gain +15. Cover stop at 110 locks −10.
    const h = computeLadderHealth({
      ...baseShort,
      avgCost: 100,
      currentPrice: 85,
      triggers: [exitAbove(110)],
    })!;
    expect(h.gainPct).toBeCloseTo(15);
    expect(h.flooredGainPct).toBeCloseTo(-10);
    expect(h.unprotectedGapPct).toBeCloseTo(25);
    expect(h.isUnprotectedGain).toBe(true);
  });

  it("a lowered cover-stop protects the short's gain", () => {
    // Cover at 90 locks +10; gain +15 → gap 5 < 6.
    const h = computeLadderHealth({
      ...baseShort,
      avgCost: 100,
      currentPrice: 85,
      triggers: [exitAbove(90)],
    })!;
    expect(h.flooredGainPct).toBeCloseTo(10);
    expect(h.isUnprotectedGain).toBe(false);
  });

  it("a price below take-profit on a short is NOT a floor", () => {
    const takeProfit = exitBelow(70, "trig-tp");
    const h = computeLadderHealth({
      ...baseShort,
      avgCost: 100,
      currentPrice: 85,
      triggers: [takeProfit],
    })!;
    expect(h.floor).toBeNull();
    expect(h.isUnprotectedGain).toBe(true);
  });

  it("trail floor uses the low-water mark: peak × (1 + pct/100)", () => {
    // low-water 80, trail 10% → cover at 88 locks +12; gain +15 → gap 3.
    const h = computeLadderHealth({
      ...baseShort,
      avgCost: 100,
      currentPrice: 85,
      peakPrice: 80,
      triggers: [trailExit(10)],
    })!;
    expect(h.hasTrail).toBe(true);
    expect(h.floor?.price).toBeCloseTo(88);
    expect(h.flooredGainPct).toBeCloseTo(12);
    expect(h.isUnprotectedGain).toBe(false);
  });

  it("water-mark-corrects a stale low-water mark above the live price", () => {
    // stored low 90 lags the live 85 → trail ratchets off min(90, 85) = 85.
    const h = computeLadderHealth({
      ...baseShort,
      avgCost: 100,
      currentPrice: 85,
      peakPrice: 90,
      triggers: [trailExit(10)],
    })!;
    expect(h.floor?.price).toBeCloseTo(93.5);
  });
});

describe("computeLadderHealth — daysSinceLadderEdit + guards", () => {
  it("computes whole days since the last ladder edit", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [exitBelow(95)],
      lastLadderEditAt: new Date("2026-06-10T12:00:00Z"), // 29 days before NOW
    })!;
    expect(h.daysSinceLadderEdit).toBe(29);
    expect(h.summary).toContain("ladder last edited 29d ago");
  });

  it("omits daysSinceLadderEdit when the caller couldn't resolve it", () => {
    const h = computeLadderHealth({
      ...baseLong,
      avgCost: 100,
      currentPrice: 110,
      triggers: [exitBelow(95)],
      lastLadderEditAt: null,
    })!;
    expect(h.daysSinceLadderEdit).toBeNull();
    expect(h.summary).not.toContain("ladder last edited");
  });

  it("returns null when avgCost is missing or non-positive", () => {
    expect(
      computeLadderHealth({ ...baseLong, avgCost: null, currentPrice: 110, triggers: [] }),
    ).toBeNull();
    expect(
      computeLadderHealth({ ...baseLong, avgCost: 0, currentPrice: 110, triggers: [] }),
    ).toBeNull();
  });

  it("returns null when there's no live price", () => {
    expect(
      computeLadderHealth({ ...baseLong, avgCost: 100, currentPrice: null, triggers: [] }),
    ).toBeNull();
  });

  it("the width with no playbook is a trade's 8%", () => {
    expect(DEFAULT_FLOOR_WIDTH_PCT).toBe(8);
  });
});

describe("isLadderEditUpdate", () => {
  it("CREATED always counts (the ladder is born with the thesis)", () => {
    expect(isLadderEditUpdate("CREATED", {})).toBe(true);
  });

  it("UPDATED counts when fieldChanges touches a ladder key", () => {
    expect(
      isLadderEditUpdate("UPDATED", { triggers: { from: [], to: [{}] } }),
    ).toBe(true);
    expect(
      isLadderEditUpdate("UPDATED", { fireMode: { from: "ASK_NOW", to: "DO_IT" } }),
    ).toBe(true);
    expect(
      isLadderEditUpdate("UPDATED", { stopLoss: { from: 65, to: 80 } }),
    ).toBe(true);
  });

  it("UPDATED does NOT count for non-ladder keys (target move, prose re-attest)", () => {
    expect(
      isLadderEditUpdate("UPDATED", { targetPrice: { from: 90, to: 100 } }),
    ).toBe(false);
    expect(isLadderEditUpdate("UPDATED", { source: { from: null, to: "USER" } })).toBe(
      false,
    );
    expect(isLadderEditUpdate("UPDATED", {})).toBe(false);
    expect(isLadderEditUpdate("UPDATED", null)).toBe(false);
  });

  it("fires and reviews never count — the exact rows the metric must not reset on", () => {
    expect(
      isLadderEditUpdate("TRIGGER_FIRED", { triggers: { from: [], to: [] } }),
    ).toBe(false);
    expect(isLadderEditUpdate("REVIEWED", {})).toBe(false);
    expect(isLadderEditUpdate("PROPOSAL_REJECTED", {})).toBe(false);
  });
});
