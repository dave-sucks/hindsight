/**
 * insider-cluster.test.ts — open-market buys only, the window edge, and buyers counted as people, not filers
 * (gap g-insider-count).
 */

import { buyersOf, describeCluster, insiderCluster, openMarketBuys, withRoles, type InsiderBuy } from "./insider-cluster";
import { evaluateTrigger } from "@/lib/agent/triggers/evaluate";
import { triggerPredicateSchema } from "@/lib/agent/triggers/schema";
import type { IndicatorSnapshot } from "./indicator-snapshot";

// Finnhub /stock/insider-transactions rows (SMMT, June 2026, as served Dec 5): the co-CEOs hold their shares jointly,
// so each files the same purchase and the same holding after it.
const rows = [
  { name: "Zanganeh Mahkam", share: 573883879, change: 3810000, transactionDate: "2026-06-12", transactionCode: "P", transactionPrice: 13.12, isDerivative: false, id: "0001507650-26-000007" },
  { name: "DUGGAN ROBERT W", share: 573883879, change: 3810000, transactionDate: "2026-06-12", transactionCode: "P", transactionPrice: 13.12, isDerivative: false, id: "0001055919-26-000007" },
  { name: "Soni Manmeet Singh", share: 3123603, change: 25000, transactionDate: "2026-06-04", transactionCode: "P", transactionPrice: 14.43, isDerivative: false, id: "0001569769-26-000004" },
  // Not buying: a grant, an option exercise, a sale.
  { name: "Grant Person", change: 50000, transactionDate: "2026-06-10", transactionCode: "A", transactionPrice: 0, isDerivative: false, id: "d" },
  { name: "Option Person", change: 10000, transactionDate: "2026-06-10", transactionCode: "M", transactionPrice: 5, isDerivative: true, id: "e" },
  { name: "Seller", change: -20000, transactionDate: "2026-06-11", transactionCode: "S", transactionPrice: 14, isDerivative: false, id: "f" },
];

describe("openMarketBuys", () => {
  it("keeps open-market purchases only, one per person per filing per day, newest first", () => {
    const buys = openMarketBuys(rows);
    expect(buys.map((b) => b.name)).toEqual(["Zanganeh Mahkam", "DUGGAN ROBERT W", "Soni Manmeet Singh"]);
  });
});

describe("insiderCluster — the window edge", () => {
  const buys = openMarketBuys(rows);
  it("counts buyers inside the window: the co-CEOs' one joint purchase is one buyer, three filers", () => {
    const c = insiderCluster(buys, 30, new Date("2026-06-20T12:00:00Z"));
    expect(c.buyers).toBe(2);
    expect(c.filers).toBe(3);
    expect(c.lowestPrice).toBe(13.12);
  });
  it("a buy exactly `days` back is still in; a day earlier is out", () => {
    // 2026-06-04 is 30 days before 2026-07-04.
    expect(insiderCluster(buys, 30, new Date("2026-07-04T12:00:00Z")).buyers).toBe(2);
    expect(insiderCluster(buys, 30, new Date("2026-07-05T12:00:00Z")).buyers).toBe(1);
    expect(insiderCluster(buys, 30, new Date("2026-07-13T12:00:00Z")).buyers).toBe(0);
  });
});

describe("describeCluster — the audit row names the buyers", () => {
  it("lists each buyer, its role off the Form 4, when, how much, and the lowest price; a joint purchase once", () => {
    const roles = new Map([
      ["0001507650-26-000007", [{ name: "Zanganeh Mahkam", role: "Co-Chief Executive Officer and Director" }]],
      ["0001055919-26-000007", [{ name: "Duggan Robert W", role: "Co-Chief Executive Officer and Director" }]],
    ]);
    const c = insiderCluster(withRoles(openMarketBuys(rows), roles), 30, new Date("2026-06-20T12:00:00Z"));
    expect(describeCluster(c)).toBe(
      "2 insiders (3 filers) bought on the open market in the last 30 days: Zanganeh Mahkam and DUGGAN ROBERT W, one purchase reported by each, Co-Chief Executive Officer and Director (06-12, 3,810,000 sh @ $13.12); " +
        "Soni Manmeet Singh, role not read (06-04, 25,000 sh @ $14.43). Lowest price paid $13.12.",
    );
  });
  it("says so when there is none", () => {
    expect(describeCluster(insiderCluster([], 30))).toBe("No open-market insider buying in the last 30 days.");
  });
});

describe("insider buying — the trigger kind", () => {
  const snap = { insiderBuys: openMarketBuys(rows) } as unknown as IndicatorSnapshot;
  const ctx = (now: string) => ({ indicators: snap, thesis: { createdAt: new Date() }, now: new Date(now) });

  it("counts buyers, not filers: two buyers in 30 days fire at two, not at three", () => {
    expect(evaluateTrigger({ watch: "insiders", value: 2, settings: { days: 30 } }, ctx("2026-06-20T12:00:00Z"))).toBe(true);
    expect(evaluateTrigger({ watch: "insiders", value: 3, settings: { days: 30 } }, ctx("2026-06-20T12:00:00Z"))).toBe(false);
  });
  it("stops firing once the buys age out", () => {
    expect(evaluateTrigger({ watch: "insiders", value: 2, settings: { days: 30 } }, ctx("2026-07-05T12:00:00Z"))).toBe(false);
  });
  it("is false with no insider data on the snapshot", () => {
    expect(
      evaluateTrigger({ watch: "insiders", value: 1, settings: { days: 30 } }, {
        indicators: {} as IndicatorSnapshot,
        thesis: { createdAt: new Date() },
        now: new Date(),
      }),
    ).toBe(false);
  });
  it("the schema accepts it and bounds it", () => {
    expect(triggerPredicateSchema.safeParse({ watch: "insiders", value: 3, settings: { days: 30 } }).success).toBe(true);
    expect(triggerPredicateSchema.safeParse({ watch: "insiders", value: 3, settings: { days: 120 } }).success).toBe(false);
  });
});

describe("AMH, a filing with several purchase lines (real Finnhub reply, 2026-09-17)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const amh = require("./__fixtures__/finnhub-insiders-AMH-2026-09-17.json").data;

  it("adds a filing's lines up — Corrigan bought 6,000 shares on Aug 24, not 100", () => {
    const buys = openMarketBuys(amh);
    const aug24 = buys.find((b) => b.name === "CORRIGAN JACK E" && b.date === "2026-08-24")!;
    // SEC's Form 4 (0001227454-26-000012): 1000 + 700 + 1800 + 2000 + 200 + 200 + 100.
    expect(aug24.shares).toBe(6000);
    expect(aug24.lowPrice).toBe(22.35);
    expect(aug24.price).toBeCloseTo(22.418, 2);
    expect(buys).toHaveLength(4);
  });

  it("the lowest price paid is the lowest line, and the buyer count is unchanged", () => {
    const c = insiderCluster(openMarketBuys(amh), 90, new Date("2026-09-17T01:30:00Z"));
    expect(c.buyers).toBe(2);
    expect(c.netShares).toBe(15_000);
    expect(c.lowestPrice).toBe(22.35);
  });
});

describe("buyers, not filers (gap g-insider-count)", () => {
  const buy = (name: string, extra: Partial<InsiderBuy> = {}): InsiderBuy => ({ name, date: "2026-11-10", shares: 1000, price: 20, ...extra });

  it("a fund filing as three entities on one Form 4 is one buyer", () => {
    const filing = "0000000001-26-000001";
    const g = buyersOf([buy("Acme Capital LP", { filing }), buy("Acme Capital GP LLC", { filing }), buy("Acme Master Fund Ltd", { filing }), buy("Jane Doe", { shares: 500, price: 21 })]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ names: ["Acme Capital LP", "Acme Capital GP LLC", "Acme Master Fund Ltd"], entity: true });
  });

  it("a fund's vehicles that bought on the same day at the same price, each on its own filing, are one buyer", () => {
    const g = buyersOf([buy("Acme Opportunities Fund LP", { filing: "a", shares: 60_000 }), buy("Acme Co-Invest LLC", { filing: "b", shares: 40_000 })]);
    expect(g).toHaveLength(1);
  });

  it("two people who bought the same day at the same price are two buyers", () => {
    expect(buyersOf([buy("Jane Doe", { filing: "a", held: 10_000 }), buy("John Roe", { filing: "b", held: 52_000 })])).toHaveLength(2);
  });

  it("marks a buyer who bought in the same month each of the three years before", () => {
    const rowsFor = (date: string) => ({ name: "Habit Person", change: 100, transactionDate: date, transactionCode: "P", transactionPrice: 10, isDerivative: false, id: date });
    const habit = openMarketBuys(["2023-11-03", "2024-11-12", "2025-11-20", "2026-11-04"].map(rowsFor));
    expect(habit.find((b) => b.date === "2026-11-04")?.routine).toBe(true);
    expect(habit.find((b) => b.date === "2025-11-20")?.routine).toBeUndefined();
    const c = insiderCluster(habit, 30, new Date("2026-11-20T12:00:00Z"));
    expect(describeCluster(c)).toContain("Habit Person, role not read, buys in November every year (11-04, 100 sh @ $10.00)");
  });

  it("takes a buyer's role from the owner of its filing whose name matches, else the filing's first owner", () => {
    const owners = new Map([["f", [{ name: "Big Fund LP", role: "10% Owner" }, { name: "Doe Jane", role: "Director" }]]]);
    const [jane, fund, other] = withRoles([buy("DOE JANE", { filing: "f" }), buy("Big Fund L.P.", { filing: "f" }), buy("Other", { filing: "g" })], owners);
    expect(jane.role).toBe("Director");
    expect(fund.role).toBe("10% Owner");
    expect(other.role).toBeUndefined();
  });
});
