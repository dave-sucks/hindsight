const accountFind = jest.fn();
const analystFind = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: {
    account: { findUnique: (...a: unknown[]) => accountFind(...a) },
    agentConfig: { findUnique: (...a: unknown[]) => analystFind(...a) },
  },
}));

import { autoStopPctProblem, effectiveAutoStop, loadAutoStopFor } from "./auto-stop";
import { autoStopPrice } from "@/lib/agent/position-sizing";

describe("stop when buying — the setting", () => {
  it("saves any percent the owner picks from 0.5% to 99%: no ceiling in code (Dec 4)", () => {
    expect([0.5, 8, 10, 15, 25, 99].map(autoStopPctProblem)).toEqual([null, null, null, null, null, null]);
    expect([0.4, 100, 0, -8, NaN, "8"].map((p) => autoStopPctProblem(p) != null)).toEqual([true, true, true, true, true, true]);
  });

  it("an analyst's own value beats the account's, one field at a time", () => {
    const account = { autoStopOnBuy: true, autoStopPct: 8 };
    expect(effectiveAutoStop(account, { autoStopOnBuy: null, autoStopPct: null })).toEqual({ on: true, pct: 8 });
    expect(effectiveAutoStop(account, { autoStopOnBuy: false, autoStopPct: 5 })).toEqual({ on: false, pct: 5 });
    expect(effectiveAutoStop(null, null)).toEqual({ on: false, pct: 8 });
  });

  it("the line is the buy price less the percent, in cents (MU approved at $906.33)", () => {
    expect(autoStopPrice(906.33, 8)).toBe(833.82);
    expect(autoStopPrice(906.33, 5)).toBe(861.01);
  });
});

describe("loadAutoStopFor — a buy no analyst owns (g-audit-no-analyst-stop)", () => {
  beforeEach(() => {
    accountFind.mockReset();
    analystFind.mockReset();
  });

  it("uses the account's Stop when buying %, not 8% from code", async () => {
    accountFind.mockResolvedValue({ autoStopOnBuy: true, autoStopPct: 6 });
    expect(await loadAutoStopFor({ analystId: null, accountId: "acct-1" })).toEqual({ on: true, pct: 6 });
    expect(accountFind).toHaveBeenCalledWith({ where: { id: "acct-1" }, select: { autoStopOnBuy: true, autoStopPct: true } });
    expect(analystFind).not.toHaveBeenCalled();
  });

  it("an analyst's buy reads its analyst, over the account", async () => {
    analystFind.mockResolvedValue({ accountId: "acct-1", autoStopOnBuy: null, autoStopPct: 10 });
    accountFind.mockResolvedValue({ autoStopOnBuy: true, autoStopPct: 6 });
    expect(await loadAutoStopFor({ analystId: "a-1", accountId: "acct-1" })).toEqual({ on: true, pct: 10 });
  });
});
