/**
 * Sizing is two dollar settings per analyst (the owner's decision, Dec 3,
 * 2026, expert review gap g-sizing-ways): Trade size, what a new buy spends,
 * and Most in one stock, adds included. The agent picks a full or a half buy;
 * an add is half the trade size. Nothing is sized from the stop.
 */
import {
  DEFAULT_TRADE_SIZE,
  mostInOneStock,
  sizeAdd,
  sizeBuy,
  sizedByOwnerLine,
  tradeSizeOf,
} from "./position-sizing";
import { SETUPS } from "@/lib/agent/knowledge/setups";

describe("the two settings", () => {
  it("the trade size is the setting; none set reads the fallback", () => {
    expect(tradeSizeOf({ tradeSize: 10_000 })).toBe(10_000);
    expect(tradeSizeOf({})).toBe(DEFAULT_TRADE_SIZE);
    expect(tradeSizeOf({ tradeSize: 0 })).toBe(DEFAULT_TRADE_SIZE);
  });

  it("most in one stock is the setting; none set reads the trade size, never a hidden multiple", () => {
    expect(mostInOneStock({ tradeSize: 10_000, maxPositionTotal: 20_000 })).toBe(20_000);
    expect(mostInOneStock({ tradeSize: 10_000, maxPositionTotal: 0 })).toBe(10_000);
    expect(mostInOneStock({ tradeSize: 10_000 })).toBe(10_000);
  });
});

describe("sizeBuy: a full or half buy of the trade size", () => {
  const settings = { tradeSize: 10_000, maxPositionTotal: 20_000 };

  it("a full buy spends the trade size", () => {
    const s = sizeBuy({ ...settings, size: "full", price: 50 });
    expect(s.notional).toBe(10_000);
    expect(s.shares).toBe(200);
    expect(s.capped).toBe(false);
    expect(s.line).toBe("A full buy: $10,000, this analyst's trade size, about 200 shares.");
  });

  it("a half buy spends half of it, and says so", () => {
    const s = sizeBuy({ ...settings, size: "half", price: 50 });
    expect(s.notional).toBe(5_000);
    expect(s.shares).toBe(100);
    expect(s.line).toBe("A half buy: $5,000, half this analyst's $10,000 trade size, about 100 shares.");
  });

  it("the stop sizes nothing: PRAX's 4-shares-by-risk and 9-by-smallest-trade become one number", () => {
    // PRAX, Dec 3: the loss math said 4 shares, the smallest trade made it 9. Now the size is the trade size.
    const s = sizeBuy({ tradeSize: 8_000, maxPositionTotal: 16_000, size: "half", price: 92 });
    expect(s.notional).toBe(4_000);
    expect(s.shares).toBe(43);
  });

  it("never over most in one stock, and the line says what capped it", () => {
    const s = sizeBuy({ tradeSize: 10_000, maxPositionTotal: 8_000, size: "full", price: 100 });
    expect(s.notional).toBe(8_000);
    expect(s.capped).toBe(true);
    expect(s.line).toContain("capped at the most this analyst may hold in one stock, $8,000");
  });

  it("a share dearer than the buy still counts one share; the order itself is sent in dollars", () => {
    const s = sizeBuy({ tradeSize: 1_000, maxPositionTotal: 2_000, size: "half", price: 900 });
    expect(s.notional).toBe(500);
    expect(s.shares).toBe(1);
  });
});

describe("sizeAdd: half the trade size, inside most in one stock", () => {
  const settings = { tradeSize: 10_000, maxPositionTotal: 20_000 };

  it("an add is half the trade size", () => {
    const s = sizeAdd({ ...settings, heldValue: 10_000, price: 50 });
    expect(s).toEqual({ notional: 5_000, line: "Add: $5,000, half this analyst's $10,000 trade size." });
  });

  it("is trimmed to the room left, and says so", () => {
    const s = sizeAdd({ ...settings, heldValue: 17_000, price: 50 });
    expect("notional" in s && s.notional).toBe(3_000);
    expect("line" in s && s.line).toContain("the room left under the most this analyst may hold in one stock ($20,000)");
  });

  it("is refused when no share fits, naming the setting and what to do instead", () => {
    const s = sizeAdd({ ...settings, heldValue: 19_990, price: 50 });
    expect("refused" in s && s.refused).toContain("the most this analyst may hold in one stock is $20,000 (the owner's setting)");
    expect("refused" in s && s.refused).toContain("Trim or wait");
  });

  it("a compounder's half buy and its add make the trade size: its two halves", () => {
    const first = sizeBuy({ ...settings, size: "half", price: 100 });
    const add = sizeAdd({ ...settings, heldValue: first.notional, price: 100 });
    expect(first.notional + ("notional" in add ? add.notional : 0)).toBe(10_000);
  });
});

describe("the owner's own number", () => {
  it("is honored, with a line when it is above the trade size", () => {
    expect(sizedByOwnerLine(12_000, { tradeSize: 10_000 })).toBe("Sized by you: $12,000, above the analyst's trade size ($10,000).");
    expect(sizedByOwnerLine(6_000, { tradeSize: 10_000 })).toBe("Sized by you: $6,000.");
  });
});

describe("no playbook carries a size multiplier", () => {
  it("every playbook says its size in words, and the ones that buy half say so in their rules", () => {
    for (const s of SETUPS) {
      expect(s).not.toHaveProperty("riskMultiplier");
      expect(s).not.toHaveProperty("addSize");
      expect(s.sizing).toMatch(/trade size/);
    }
    const half = SETUPS.filter((s) => (s.rules ?? []).some((r) => /^Buys (half|in two halves)/.test(r))).map((s) => s.id).sort();
    expect(half).toEqual(["COMPOUNDER_ACCUMULATION", "EPISODIC_PIVOT", "PRE_CATALYST"]);
  });
});
