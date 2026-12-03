import { isNamedSetup } from "@/lib/agent/knowledge/setups";
import { CASES, EXPECTATIONS } from "./cases";

describe("the case set (T3)", () => {
  it("has one record per id", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
  });

  it("names a real playbook, with an expectation, wherever a case names one", () => {
    for (const c of CASES) {
      if (c.playbook) expect(isNamedSetup(c.playbook)).toBe(true);
      if (c.expectation) {
        expect(c.expectation.playbook).toBe(c.playbook);
        expect(EXPECTATIONS[c.expectation.playbook]).toBeDefined();
      }
    }
  });

  it("dates each case by its id", () => {
    for (const c of CASES) expect(c.id).toContain(`${c.ticker.toLowerCase()}-${c.date}`);
  });

  it("holds both sides, in every kind of market", () => {
    const moves = new Set(CASES.map((c) => c.move));
    for (const m of ["BUY", "STAY_AWAY", "SELL", "HOLD"]) expect(moves.has(m as never)).toBe(true);
    expect(new Set(CASES.map((c) => c.market)).size).toBe(7);
    expect(CASES.some((c) => c.survivorBias)).toBe(true);
  });
});
