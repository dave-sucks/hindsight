jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/alpaca", () => ({ getAccount: jest.fn() }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));

import { overCash } from "./margin";

describe("overCash — Use margin off: a buy is paid from cash", () => {
  it("passes a buy the cash covers, to the cent", () => {
    expect(overCash(8000, 8000)).toBeNull();
    expect(overCash(7999.99, 8000)).toBeNull();
  });

  it("refuses one bigger than the cash, saying the cash and the cost", () => {
    expect(overCash(8000, 4000)).toBe("The account has $4,000.00 in cash and this buy is $8,000.00. Use margin is off (the owner's setting), so a buy is paid from cash only. Wait for cash: a sale, or a waiting buy withdrawn or declined. Or the owner turns Use margin on (Settings → Trade approvals).");
  });

  it("refuses on negative cash (margin already in use)", () => {
    expect(overCash(100, -2500)).toContain("The account has -$2,500.00 in cash");
  });

  it("refuses when the cash can't be read", () => {
    expect(overCash(100, null)).toContain("Couldn't read the account's cash");
  });
});

describe("overCash — the buys not yet paid for are counted against the cash", () => {
  it("passes a buy the cash left after them covers", () => {
    expect(overCash(3000, 10000, { count: 2, cost: 7000 })).toBeNull();
  });

  it("refuses one the cash left can't cover, saying what is held", () => {
    expect(overCash(4000, 10000, { count: 2, cost: 7000 })).toBe(
      "The account has $10,000.00 in cash; $7,000.00 of it is held for 2 buys waiting for approval or not yet filled, which leaves $3,000.00, and this buy is $4,000.00. Use margin is off (the owner's setting), so a buy is paid from cash only. Wait for cash: a sale, or a waiting buy withdrawn or declined. Or the owner turns Use margin on (Settings → Trade approvals).",
    );
    expect(overCash(4000, 10000, { count: 1, cost: 7000 })).toContain("held for a buy waiting for approval or not yet filled");
  });
});

describe("overCash — the refusal names the next step", () => {
  it("a full buy whose half fits: propose it at half, or wait", () => {
    expect(overCash(4000, 3000, undefined, { canHalve: true })).toContain("Half ($2,000.00) fits: propose it at half, or wait for cash. Or the owner turns Use margin on");
  });
  it("half doesn't fit, or it can't be halved: wait for cash, or the switch", () => {
    expect(overCash(8000, 3000, undefined, { canHalve: true })).toContain("Wait for cash: a sale, or a waiting buy withdrawn or declined. Or the owner turns Use margin on");
    expect(overCash(4000, 3000)).toContain("Wait for cash");
  });
});
