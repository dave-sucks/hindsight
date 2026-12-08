import { getSetup } from "@/lib/agent/knowledge/setups";
import { playbookExpects } from "@/lib/thesis/playbook-expects";

// Bought Monday Nov 2, 2026; read Monday Nov 16: ten sessions later.
const opened = new Date("2026-11-02T15:00:00Z");
const now = new Date("2026-11-16T18:00:00Z");

describe("the line under a stock's playbook", () => {
  it("a holding: where the buy expects it, by about when, how far along, and where it is wrong", () => {
    const line = playbookExpects({
      status: "HOLDING",
      setupId: "BASE_BREAKOUT",
      expectation: { setupId: "BASE_BREAKOUT", from: 100, to: 120, tradingDays: 40, floor: 92 },
      position: { avgCost: 100, openedAt: opened },
      price: 107,
      now,
    });
    // 40 sessions after Nov 2, past Thanksgiving and Christmas.
    expect(line).toBe("Expects $120.00 by about Dec 30 (10 of 40 trading days used, 35% of the way). Wrong under $92.00.");
  });

  it("a holding under its buy says so instead of a negative share", () => {
    const line = playbookExpects({
      status: "HOLDING",
      setupId: "BASE_BREAKOUT",
      expectation: { setupId: "BASE_BREAKOUT", from: 100, to: 120, tradingDays: 40, floor: 92 },
      position: { avgCost: 100, openedAt: opened },
      price: 95,
      now,
    });
    expect(line).toBe("Expects $120.00 by about Dec 30 (10 of 40 trading days used, still under the buy). Wrong under $92.00.");
  });

  it("a holding into a dated event names the day, so many days before it", () => {
    const line = playbookExpects({
      status: "HOLDING",
      setupId: "PRE_CATALYST",
      expectation: { setupId: "PRE_CATALYST", from: 10, to: 12, tradingDays: 25, by: "2026-12-11", floor: 9.2 },
      position: { avgCost: 10, openedAt: opened },
      price: 11,
      now,
    });
    expect(line).toBe("Expects $12.00 by Dec 11, 7 days before the event (10 of 25 trading days used, 50% of the way). Wrong under $9.20.");
  });

  it("a watch: what it would expect if bought at its buy line", () => {
    const line = playbookExpects({
      status: "WATCHING",
      setupId: "MOMENTUM_FLAG",
      expectation: { setupId: "MOMENTUM_FLAG", from: 50, to: 60, tradingDays: 30, floor: 46.5 },
      position: null,
      price: 48,
      now,
    });
    expect(line).toBe("If bought at $50.00: expects $60.00 (+20.0%) in about 30 trading days. Wrong under $46.50.");
  });

  it("a watch before an event", () => {
    const line = playbookExpects({
      status: "WATCHING",
      setupId: "PRE_CATALYST",
      expectation: { setupId: "PRE_CATALYST", from: 10, to: 12, tradingDays: 18, by: "2026-12-11", floor: null },
      position: null,
      price: 9.5,
      now,
    });
    expect(line).toBe("If bought at $10.00: expects $12.00 (+20.0%) by Dec 11, 7 days before the event.");
  });

  it("nothing priced: what the playbook expects, and why there are no numbers", () => {
    const base = { setupId: "EPISODIC_PIVOT", position: null, price: 30, now };
    expect(playbookExpects({ ...base, status: "HOLDING", expectation: null })).toBe(
      "Its playbook expects +25% from the buy in about 30 trading days. This buy came before buys kept what they expect.",
    );
    expect(playbookExpects({ ...base, status: "WATCHING", expectation: "no buy" })).toBe(
      "Its playbook expects +25% from the buy in about 30 trading days. No buy line to price it from yet.",
    );
  });

  it("a playbook that expects nothing has no line: its own sentence says how long it is held", () => {
    expect(
      playbookExpects({ status: "HOLDING", setupId: "COMPOUNDER_ACCUMULATION", expectation: null, position: { avgCost: 100, openedAt: opened }, price: 110, now }),
    ).toBeNull();
    expect(getSetup("COMPOUNDER_ACCUMULATION")?.line).toMatch(/^A business held for years: .*; no deadline\.$/);
  });
});
