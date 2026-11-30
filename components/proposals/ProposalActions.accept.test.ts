/**
 * Accept opens the order first, and its Accept sends only what you changed.
 * PRAX's buy proposal, Nov 27 9:35 AM: 9 shares, "Sell if below $260.77". The
 * dialog fills its inputs from the proposal as text; accepted untouched, the
 * body is empty, the same plain approve the old one-click Accept sent, so the
 * server records no edit and the analyst's sell price stays the analyst's.
 */
jest.mock("@/components/agent/sheets/ThesisTriggersSection", () => ({ ThesisTriggersSection: () => null }));

import { acceptBody, type ProposedOrder } from "./ProposalActions";

const prax: ProposedOrder = { intent: "OPEN", side: "BUY", symbol: "PRAX", quantity: 9, stopLoss: 260.77 };
/** The inputs as the dialog fills them: String() of the proposal's numbers. */
const asLoaded = [String(prax.quantity), String(prax.stopLoss)] as const;

describe("Accept on PRAX's buy proposal", () => {
  it("sends nothing changed when you accept it as it came: the plain approve", () => {
    expect(acceptBody(prax, ...asLoaded)).toEqual({});
  });

  it("sends the shares you changed, and only them", () => {
    expect(acceptBody(prax, "5", asLoaded[1])).toEqual({ quantity: 5 });
  });

  it("sends the sell price you changed, and only it", () => {
    expect(acceptBody(prax, asLoaded[0], "275")).toEqual({ stopLoss: 275 });
  });

  it("sends nothing for a sale: it goes as proposed", () => {
    const sale: ProposedOrder = { intent: "CLOSE", side: "SELL", symbol: "IOT", quantity: 300, stopLoss: 35 };
    expect(acceptBody(sale, "100", "30")).toEqual({});
  });
});
