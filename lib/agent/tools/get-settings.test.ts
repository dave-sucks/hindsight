/**
 * get_settings: the account's own settings in Settings' words, for the run's book, then the sell rules every
 * holding inherits and the market triggers. Made-up values.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { settingRows, settingsText, type AccountSettings } from "./get-settings";

const account: AccountSettings = {
  id: "acct",
  requireApprovalBuysLive: true,
  requireApprovalSellsLive: true,
  requireApprovalBuysPaper: false,
  requireApprovalSellsPaper: false,
  cardWaitDays: 3,
  buysNeedPlaybook: true,
  useMargin: false,
  buyChasePct: 3,
  autoStopOnBuy: true,
  autoStopPct: 8,
  agentsOnlyRaiseStops: true,
  holdingMustCarrySale: true,
  triggers: [{ id: "floor", predicate: { watch: "price", is: "below", value: 90 }, action: "EXIT", rationale: "r", source: "PRINCIPAL" }],
  triggersSeededAt: new Date("2026-11-01T00:00:00Z"),
  marketTriggers: [{ id: "up", predicate: { watch: "price", is: "above", value: 150 }, action: "RUN_PORTFOLIO_MANAGER" }],
};

describe("get_settings", () => {
  it("reads the approval switches of the run's own book", () => {
    expect(settingRows(account, "LIVE").slice(0, 2)).toEqual([["Buys need your approval", "on"], ["Sales need your approval", "on"]]);
    expect(settingRows(account, "PAPER").slice(0, 2)).toEqual([["Buys need your approval", "off"], ["Sales need your approval", "off"]]);
  });

  it("says each setting in Settings' words, a number with its unit", () => {
    expect(Object.fromEntries(settingRows(account, "LIVE"))).toMatchObject({
      "How long a proposed trade waits for you": "3 trading days, to that day's close",
      "Most a buy may pay over its trigger price": "3%",
      "Stop when buying": "on, 8% under the buy",
      "A holding must carry a sale": "on",
    });
    expect(Object.fromEntries(settingRows({ ...account, autoStopOnBuy: false }, "LIVE"))["Stop when buying"]).toBe("off");
  });

  it("then the sell rules every holding inherits and the market triggers, each as its sentence", () => {
    const text = settingsText(account, "LIVE");
    expect(text).toContain("- Sell if below $90");
    expect(text).toContain("- Run the Portfolio Manager if above $150");
    expect(settingsText({ ...account, triggers: [], marketTriggers: [] }, "LIVE").match(/- none/g)).toHaveLength(2);
  });
});
