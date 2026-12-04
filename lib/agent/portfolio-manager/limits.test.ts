jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { WATCHES_A_RUN, managerPick } from "./limits";
import { rowForModel } from "@/lib/agent/row-for-model";
import { buildSnapshot, snapshotText, firstSentence } from "@/lib/portfolio/snapshot";

const names = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `T${from + i}`);
const HELD = new Set(["V", "CEG"]);

describe("the Portfolio Manager's get_theses", () => {
  it("needs tickers: the whole account is not returned", () => {
    expect(managerPick({}, {}, HELD).refused).toMatch(/Name the stocks by ticker/);
  });

  it("returns any holding, and a limited number of watched stocks a run", () => {
    const ctx = {};
    const first = managerPick(ctx, { tickers: ["v", "CEG", ...names(40)] }, HELD);
    expect(first.tickers).toEqual(["V", "CEG", ...names(WATCHES_A_RUN)]);
    expect(first.note).toMatch(new RegExp(`Not returned: T${WATCHES_A_RUN}`));
    // A later call gets no new watch; a holding and a watch already asked about come back.
    expect(managerPick(ctx, { tickers: names(5, 20) }, HELD).refused).toBeTruthy();
    expect(managerPick(ctx, { tickers: ["t0", "V"] }, HELD).tickers).toEqual(["T0", "V"]);
  });

  it("gets a holding and a watch with the same fields, the row every agent gets, without the long research", () => {
    const row = {
      ticker: "NVDA", id: "th1", coreBelief: "Demand outruns supply.", kpis: ["Supply stays short", "Orders fall"], convictionRationale: "Backlog is signed.",
      bullCase: { bullets: [{ text: "bull" }] }, bearCase: { bullets: [{ text: "bear" }] }, snapshot: "A long snapshot.",
      triggers: [{ id: "t1", says: "Sell if below $150" }], latestEarnings: { bullets: [{ text: "Beat." }, { text: "Raised." }, { text: "A third bullet." }] },
      context: "the one list",
    };
    const held = rowForModel({ ...row, status: "HOLDING" }) as Record<string, unknown>;
    const watch = rowForModel({ ...row, status: "WATCHING" }) as Record<string, unknown>;
    expect(Object.keys(held)).toEqual(Object.keys(watch));
    expect(held).toMatchObject({ kpis: ["Supply stays short", "Orders fall"], conviction_rationale: "Backlog is signed.", said: "the one list" });
    for (const k of ["bull_case", "bear_case", "snapshot", "latestEarnings", "situations"]) expect(held[k]).toBeUndefined();
  });
});

describe("its trades and notes have no count of their own (expert review 5.7-6, 5.7-9)", () => {
  it("the limits file holds only the read and research budgets: no proposal count and no note rule", () => {
    const limits = jest.requireActual("./limits") as Record<string, unknown>;
    expect(Object.keys(limits).sort()).toEqual(["NEW_STOCKS_A_RUN", "WATCHES_A_RUN", "isManagerRun", "managerPick", "managerReadSchema", "newStockRefusal"]);
  });
});

describe("the snapshot's holdings and the book", () => {
  const snap = buildSnapshot({
    day: "2026-11-17", live: false, at: "2026-11-17T21:00:00Z", cash: 1000, contributed: 2000, trades: [],
    holdings: [{ ticker: "V", shares: 2, avgCost: 400, price: 420, prevClose: 410, analyst: "Secular Compounder", move5dPct: -0.9, move20dPct: 3.1, conviction: "HIGH" }],
    waiting: [{ side: "BUY", ticker: "WST", shares: 18, firstProposed: "2026-11-09T15:00:00Z", times: 4, note: null, analyst: "Secular Compounder" }],
  });

  it("a holding's line carries its 5- and 20-day moves, and its conviction", () => {
    expect(snapshotText(snap)).toContain("since bought at $400.00: +5.0% (+$40) · 5-day −0.9%, 20-day +3.1% · conviction HIGH · Secular Compounder");
  });

  it("a holding loaded without them reads as it did", () => {
    const plain = buildSnapshot({ day: "2026-11-17", live: false, at: "2026-11-17T21:00:00Z", cash: 0, contributed: null, trades: [], waiting: [], holdings: [{ ticker: "V", shares: 2, avgCost: 400, price: 420, prevClose: 410, analyst: null }] });
    expect(snapshotText(plain)).toMatch(/since bought at \$400\.00: \+5\.0% \(\+\$40\)$/m);
  });

  it("the belief's first sentence is whole", () => {
    expect(firstSentence("Constellation is the largest U.S. nuclear generator, and Inc. filings show it. A second sentence.")).toBe("Constellation is the largest U.S. nuclear generator, and Inc. filings show it.");
  });
});
