jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { NEW_STOCKS_A_RUN, isAccountRun, newStockRefusal } from "./limits";
import { rowForModel } from "@/lib/agent/row-for-model";
import { firstSentence } from "@/lib/portfolio/snapshot";

describe("an account run", () => {
  it("is keyed on the record's subject, the account", () => {
    expect(isAccountRun({ subject: "account" })).toBe(true);
    expect(isAccountRun({})).toBe(false);
  });

  it("sends up to three new stocks to research a run, and says so in the plural (ER-129)", () => {
    expect(NEW_STOCKS_A_RUN).toBe(3);
    expect(newStockRefusal(["A", "B", "C"], "D")).toBe('You have sent 3 new stocks to research this run, the most a run may (A, B, C). Name $D under "What the account needs" in your write-up.');
  });

  it("gets a holding and a watch with the same fields, the row every agent gets, without the long research", () => {
    const row = {
      ticker: "NVDA", id: "th1", coreBelief: "Demand outruns supply.", kpis: ["Supply stays short", "Orders fall"], convictionRationale: "Backlog is signed.",
      bullCase: { bullets: [{ text: "bull" }] }, bearCase: { bullets: [{ text: "bear" }] }, snapshot: "A long snapshot.",
      triggers: [{ id: "t1", says: "Sell if below $150" }], latestEarnings: { bullets: [{ text: "Beat." }, { text: "Raised." }, { text: "A third bullet." }] },
      context: "the one list",
    };
    const held = rowForModel({ ...row, status: "HOLDING" }, { depth: "row" }) as Record<string, unknown>;
    const watch = rowForModel({ ...row, status: "WATCHING" }, { depth: "row" }) as Record<string, unknown>;
    expect(Object.keys(held)).toEqual(Object.keys(watch));
    expect(held).toMatchObject({ kpis: ["Supply stays short", "Orders fall"], conviction_rationale: "Backlog is signed.", said: "the one list" });
    for (const k of ["bull_case", "bear_case", "snapshot", "latestEarnings", "situations"]) expect(held[k]).toBeUndefined();
  });
});

describe("its trades and notes have no count of their own (expert review 5.7-6, 5.7-9)", () => {
  it("the limits file holds only the research budget: no proposal count and no note rule", () => {
    const limits = jest.requireActual("./limits") as Record<string, unknown>;
    expect(Object.keys(limits).sort()).toEqual(["NEW_STOCKS_A_RUN", "isAccountRun", "newStockRefusal"]);
  });
});

describe("a first sentence", () => {
  it("the belief's first sentence is whole", () => {
    expect(firstSentence("Constellation is the largest U.S. nuclear generator, and Inc. filings show it. A second sentence.")).toBe("Constellation is the largest U.S. nuclear generator, and Inc. filings show it.");
  });
});
