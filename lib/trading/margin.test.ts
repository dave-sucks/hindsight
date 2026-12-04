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
    expect(overCash(8000, 4000)).toBe("The account has $4,000.00 in cash and this buy is $8,000.00. Use margin is off (the owner's setting), so a buy is paid from cash only.");
  });

  it("refuses on negative cash (margin already in use)", () => {
    expect(overCash(100, -2500)).toContain("The account has -$2,500.00 in cash");
  });

  it("refuses when the cash can't be read", () => {
    expect(overCash(100, null)).toContain("Couldn't read the account's cash");
  });
});

describe("overCash — the buys waiting for approval are counted against the cash", () => {
  it("passes a buy the cash left after them covers", () => {
    expect(overCash(3000, 10000, { count: 2, cost: 7000 })).toBeNull();
  });

  it("refuses one the cash left can't cover, saying what waits", () => {
    expect(overCash(4000, 10000, { count: 2, cost: 7000 })).toBe(
      "The account has $10,000.00 in cash, $7,000.00 of it for the 2 buys waiting for approval ($3,000.00 left), and this buy is $4,000.00. Use margin is off (the owner's setting), so a buy is paid from cash only.",
    );
    expect(overCash(4000, 10000, { count: 1, cost: 7000 })).toContain("for the buy waiting for approval");
  });
});
