/**
 * Sizing is two dollar settings per analyst (the owner's decision, Dec 3,
 * 2026, expert review gap g-sizing-ways): Trade size, what a new buy spends,
 * and Most in one stock, adds included. The agent picks a full or a half buy;
 * an add is half the trade size. Nothing is sized from the stop.
 */
import {
  NO_TRADE_SIZE,
  mostInOneStock,
  sizeAdd,
  sharesFor,
  sizeBuy,
  sizedByOwnerLine,
  tradeSizeOf,
} from "./position-sizing";
import { SETUPS } from "@/lib/agent/knowledge/setups";

/** A buy that sized: the tests below all have a trade size. */
const buy = (p: Parameters<typeof sizeBuy>[0]) => {
  const s = sizeBuy(p);
  if ("refused" in s) throw new Error(s.refused);
  return s;
};

describe("the two settings", () => {
  it("each is the owner's setting, or not set: no number from code stands in", () => {
    expect(tradeSizeOf({ tradeSize: 10_000 })).toBe(10_000);
    expect(tradeSizeOf({})).toBeNull();
    expect(tradeSizeOf({ tradeSize: 0 })).toBeNull();
    expect(mostInOneStock({ tradeSize: 10_000, maxPositionTotal: 20_000 })).toBe(20_000);
    expect(mostInOneStock({ tradeSize: 10_000 })).toBeNull();
  });

  it("a buy or an add with no trade size is refused, saying the owner names the dollars", () => {
    expect(sizeBuy({ size: "full", price: 50 })).toEqual({ refused: NO_TRADE_SIZE });
    expect(sizeAdd({ heldValue: 5_000, price: 50 })).toEqual({ refused: NO_TRADE_SIZE });
    expect(NO_TRADE_SIZE).toContain("the owner names the dollars");
  });

  it("with no most in one stock, code caps nothing of its own", () => {
    expect(buy({ tradeSize: 10_000, size: "full", price: 50 }).capped).toBe(false);
    expect(sizeAdd({ tradeSize: 10_000, heldValue: 50_000, price: 50 })).toEqual({ notional: 5_000, line: "Add: $5,000, half this analyst's $10,000 trade size." });
  });
});

describe("sizeBuy: a full or half buy of the trade size", () => {
  const settings = { tradeSize: 10_000, maxPositionTotal: 20_000 };

  it("a full buy spends the trade size", () => {
    const s = buy({ ...settings, size: "full", price: 50 });
    expect(s.notional).toBe(10_000);
    expect(s.shares).toBe(200);
    expect(s.capped).toBe(false);
    expect(s.line).toBe("A full buy: $10,000, this analyst's trade size, about 200 shares.");
  });

  it("a half buy spends half of it, and says so", () => {
    const s = buy({ ...settings, size: "half", price: 50 });
    expect(s.notional).toBe(5_000);
    expect(s.shares).toBe(100);
    expect(s.line).toBe("A half buy: $5,000, half this analyst's $10,000 trade size, about 100 shares.");
  });

  it("the stop sizes nothing: PRAX's 4-shares-by-risk and 9-by-smallest-trade become one number", () => {
    // PRAX, Dec 3: the loss math said 4 shares, the smallest trade made it 9. Now the size is the trade size.
    const s = buy({ tradeSize: 8_000, maxPositionTotal: 16_000, size: "half", price: 92 });
    expect(s.notional).toBe(4_000);
    expect(s.shares).toBe(43);
  });

  it("never over most in one stock, and the line says what capped it", () => {
    const s = buy({ tradeSize: 10_000, maxPositionTotal: 8_000, size: "full", price: 100 });
    expect(s.notional).toBe(8_000);
    expect(s.capped).toBe(true);
    expect(s.line).toContain("capped at the most this analyst may hold in one stock, $8,000");
  });

  it("a share dearer than the buy still counts one share", () => {
    const s = buy({ tradeSize: 1_000, maxPositionTotal: 2_000, size: "half", price: 900 });
    expect(s.notional).toBe(500);
    expect(s.shares).toBe(1);
  });
});

describe("the shares: the whole number closest to the dollars", () => {
  it("rounds to the nearest share, not always down: LLY's $5,000 half is 4 shares ($5,433), not 3 ($4,075)", () => {
    const s = buy({ tradeSize: 10_000, maxPositionTotal: 20_000, size: "half", price: 1_358.29 });
    expect(s.notional).toBe(5_000);
    expect(s.shares).toBe(4);
    expect(s.line).toBe("A half buy: $5,000, half this analyst's $10,000 trade size, about 4 shares.");
    expect(sharesFor(5_000, 650.63)).toBe(8);
    expect(sharesFor(5_000, 1_400)).toBe(4);
    expect(sharesFor(5_000, 1_500)).toBe(3);
  });

  it("never rounds up past most in one stock", () => {
    // $10,000 at $1,300 is 7.7 shares; 8 would be $10,400, over the $10,000 most, so 7.
    expect(buy({ tradeSize: 10_000, maxPositionTotal: 10_000, size: "full", price: 1_300 }).shares).toBe(7);
    expect(buy({ tradeSize: 10_000, maxPositionTotal: 20_000, size: "full", price: 1_300 }).shares).toBe(8);
    expect(sharesFor(10_000, 1_300, 10_000)).toBe(7);
  });

  it("at least one share, and one when there is no price", () => {
    expect(sharesFor(100, 900)).toBe(1);
    expect(sharesFor(5_000, 0)).toBe(1);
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
    const first = buy({ ...settings, size: "half", price: 100 });
    const add = sizeAdd({ ...settings, heldValue: first.notional, price: 100 });
    expect(first.notional + ("notional" in add ? add.notional : 0)).toBe(10_000);
  });
});

describe("the owner's own number", () => {
  it("is honored, with a line when it is above the trade size", () => {
    expect(sizedByOwnerLine(12_000, { tradeSize: 10_000 })).toBe("Sized by the owner: $12,000, above the analyst's trade size ($10,000).");
    expect(sizedByOwnerLine(6_000, { tradeSize: 10_000 })).toBe("Sized by the owner: $6,000.");
  });
});

describe("no playbook carries a size multiplier", () => {
  it("every playbook says its size in words, and the ones that buy half say so in their rules", () => {
    for (const s of SETUPS) {
      expect(s).not.toHaveProperty("riskMultiplier");
      expect(s).not.toHaveProperty("addSize");
      expect(s.words.rules[0]).toMatch(/trade size/);
    }
    const half = SETUPS.filter((s) => /^Buys (half|in two equal halves)/.test(s.words.rules[0])).map((s) => s.id).sort();
    expect(half).toEqual(["COMPOUNDER_ACCUMULATION", "EPISODIC_PIVOT", "PRE_CATALYST", "SECTOR_SELLOFF_LEADER"]);
  });
});
