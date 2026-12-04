/**
 * What a buy or an add loses at its floor, in dollars, said by the tool (the lead, LUXE Dec 4): a trade's
 * reason ends with where it's wrong in dollars on this trade, and no model does that sum itself.
 * LUXE: 474 shares bought at $10.46, floor $9.63 — $393 at the floor.
 */
// The replies' helpers only: the tool's module pulls in the database client.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { addWholeLine } from "./add-sizing";
import { positionLine } from "./place-trade";
import { proposedLine } from "@/lib/proposals/maybe-await-approval";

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

describe("the dollars a sale or trim realizes, in the proposal's reply (the lead, Dec 4)", () => {
  it("a sale says its gain on these shares", () => {
    expect(proposedLine({ intent: "CLOSE", direction: "LONG", ticker: "MU", shares: 31, price: 700, avgCost: 689.05 })).toBe(
      "Proposed selling 31 MU at about $700.00, $21,700, up 1.6% from our $689.05: a $339 gain on these shares.",
    );
  });

  it("a trim under our cost says its loss", () => {
    expect(proposedLine({ intent: "PARTIAL_CLOSE", direction: "LONG", ticker: "NVDA", shares: 10, price: 150, avgCost: 218.23 })).toBe(
      "Proposed trimming 10 NVDA at about $150.00, $1,500, down 31.3% from our $218.23: a $682 loss on these shares.",
    );
  });

  it("a short bought back above its sale is a loss", () => {
    expect(proposedLine({ intent: "CLOSE", direction: "SHORT", ticker: "XYZ", shares: 10, price: 110, avgCost: 100 })).toMatch(/: a \$100 loss on these shares\.$/);
  });

  it("an add and a buy realize nothing", () => {
    expect(proposedLine({ intent: "ADD", direction: "LONG", ticker: "MU", shares: 5, price: 700, avgCost: 689.05 })).not.toMatch(/gain on|loss on/);
    expect(proposedLine({ intent: "OPEN", direction: "LONG", ticker: "MU", shares: 5, price: 700 })).not.toMatch(/gain on|loss on/);
  });
});
