/**
 * What a buy or an add loses at its floor, in dollars, said by the tool (the lead, LUXE Dec 4): a trade's
 * reason ends with where it's wrong in dollars on this trade, and no model does that sum itself.
 * LUXE: 474 shares bought at $10.46, floor $9.63 — $393 at the floor.
 */
// The replies' helpers only: the tool's module pulls in the database client.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { addWholeLine } from "./add-sizing";
import { positionLine } from "./place-trade";

describe("the loss at the floor, in the trade tools' replies", () => {
  it("a buy says what it loses at its floor", () => {
    const line = positionLine({ shares: 474, notional: 4958, entry: 10.46, equity: 109_000, stop: 9.63, direction: "LONG", floorBy: "playbook", hasPlaybook: true });
    expect(line).toBe("The position: 474 shares, $4,958, 4.5% of the account. Floor $9.63, 7.9% under the buy, priced by code from today's chart. It loses $393 at the floor ($9.63).");
  });

  it("a short counts the floor above the buy", () => {
    expect(positionLine({ shares: 10, notional: 1000, entry: 100, equity: null, stop: 108, direction: "SHORT", floorBy: "agent", hasPlaybook: false })).toMatch(/It loses \$80 at the floor \(\$108\.00\)\.$/);
  });

  it("a buy with no floor says no loss", () => {
    expect(positionLine({ shares: 10, notional: 1000, entry: 100, equity: null, stop: null, direction: "LONG", floorBy: "agent", hasPlaybook: true })).not.toMatch(/loses/);
  });

  it("an add says what the add itself loses at the floor, beside the whole holding", () => {
    const line = addWholeLine({ ticker: "MU", direction: "LONG", qty: 30, avgCost: 700, price: 760, floor: 690, equity: 100_000, added: 10 });
    expect(line).toBe("After the add: 30 MU at an average $700.00. At its $690.00 floor the whole holding sells $300 under its cost, 0.3% of the account. This add loses $700 at the floor ($690.00).");
  });

  it("a passed floor names no loss, as before", () => {
    expect(addWholeLine({ ticker: "MU", direction: "LONG", qty: 30, avgCost: 700, price: 680, floor: 690, equity: null, added: 10 })).not.toMatch(/This add loses/);
  });
});
