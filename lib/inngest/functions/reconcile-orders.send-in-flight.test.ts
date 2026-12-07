/**
 * An order with no broker id, sent moments ago, is not taken as never sent: its send may still land
 * (the 2-minute grace cancelPosition gives, SEND_IN_FLIGHT_MS). Found in the second read of #1317.
 */
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn(async () => undefined) } }));
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { __test__ as reconcile } from "./reconcile-orders";

const NOW = new Date("2026-12-07T15:00:00Z");
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);

describe("the order check's grace for a send still landing", () => {
  it("an approval sent 30 s ago, or a buy with no card made 90 s ago, is still landing", () => {
    expect(reconcile.stillLanding({ alpacaSubmittedAt: ago(30), createdAt: ago(3600) }, NOW)).toBe(true);
    expect(reconcile.stillLanding({ alpacaSubmittedAt: null, createdAt: ago(90) }, NOW)).toBe(true);
    // Through an Inngest step the dates are strings.
    expect(reconcile.stillLanding({ alpacaSubmittedAt: ago(30).toISOString(), createdAt: null }, NOW)).toBe(true);
  });

  it("sent more than two minutes ago, or never stamped, it is read as Alpaca has it", () => {
    expect(reconcile.stillLanding({ alpacaSubmittedAt: ago(121), createdAt: ago(121) }, NOW)).toBe(false);
    expect(reconcile.stillLanding({ alpacaSubmittedAt: null, createdAt: null }, NOW)).toBe(false);
  });
});
