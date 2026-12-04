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
