/**
 * The trade card says what is held, and a holding comes only from fills
 * (DOCU, 2026-12-04: a withdrawn 27-share buy read "Holding 27 shares" with
 * Buy and Sell). A move to another analyst reads as the move, never as a trim
 * (CSCO, 2026-12-04: "Proposal · Trim 35 shares" on a move to Tech Leaders).
 */
// The card's buttons import server actions; nothing here reads the database.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
// The answer buttons need the app router; the card's words are what's tested here.
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TradeSummary, type TradeSummaryProps } from "./trade-summary";
import type { ThesisStatePosition } from "@/lib/types/thesis-sheet";

const text = (props: Omit<TradeSummaryProps, "look">) =>
  renderToStaticMarkup(createElement(TradeSummary, { look: "card", ...props })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const DOCU: ThesisStatePosition = { id: "pos-docu", quantity: 27, avgCost: 91.505, openedAt: "2026-12-04T14:40:31Z", daysHeld: 0, closed: false, closedAt: "2026-12-04T21:20:03Z" };
const CSCO: ThesisStatePosition = { id: "pos-csco", quantity: 35, avgCost: 108.49, openedAt: "2026-12-03T20:40:56Z", daysHeld: 1, closed: false };

describe("a holding is its fills", () => {
  it("a buy that never filled holds nothing: it says how it ended, with no days held", () => {
    const html = text({ position: { ...DOCU, traded: false, ended: "withdrawn" }, pnl: null, pendingProposal: null, direction: "LONG" });
    expect(html).toContain("Proposal · Buy");
    expect(html).toContain("Withdrawn — Buy 27 shares, $2,470.63 cost");
    expect(html).not.toContain("Holding");
    expect(html).not.toContain("Held 0 days");
  });

  it("a filled position still reads as the holding it is", () => {
    const html = text({ position: CSCO, pnl: null, pendingProposal: null, direction: "LONG" });
    expect(html).toContain("Holding 35 shares");
    expect(html).toContain("Held 1 day");
  });
});

describe("a move to another analyst", () => {
  it("is titled where it goes, and the line stays the holding's", () => {
    const html = text({
      position: CSCO,
      pnl: null,
      pendingProposal: { orderId: "o-move", intent: "MOVE", quantity: 35, expiresAt: null, rationale: null, move: { toAnalyst: "Tech Leaders", fromAnalyst: "PEAD Specialist" } },
      direction: "LONG",
    });
    expect(html).toContain("Proposal · Move to Tech Leaders");
    expect(html).not.toContain("Trim");
    expect(html).toContain("Holding 35 shares");
  });
});
