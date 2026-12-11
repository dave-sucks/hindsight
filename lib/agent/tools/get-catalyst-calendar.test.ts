/**
 * get_catalyst_calendar's events on the run page (ER-150, final review item 5): the run page's one table, a row each
 * with the stock first, never a sentence beside each ticker. The model reads the same rows as lines (itemsText).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn() }));

import { eventsTable } from "./get-catalyst-calendar";
import { itemsText } from "@/lib/agent/reply-lines";
import type { CatalystEvent } from "@/lib/market-data/catalyst-calendar";

const event = (over: Partial<CatalystEvent>): CatalystEvent => ({
  ticker: "BBIO", company: "BridgeBio", kind: "PDUFA", eventDate: "2026-12-14", datePrecision: "day", daysAway: 3,
  announcedDate: "2026-10-02", quote: "", url: "", ...over,
});

describe("get_catalyst_calendar's events", () => {
  it("are one table, a row each, the stock first; a month the filing gave alone is said as the month", () => {
    const t = eventsTable([event({}), event({ ticker: "SRRK", company: "Scholar Rock", eventDate: "2027-02-01", datePrecision: "month", daysAway: 52 })]);
    expect(t.columns).toEqual(["Event", "Date", "When", "Company", "Announced"]);
    expect(t.rows).toEqual([
      { ticker: "BBIO", cells: ["PDUFA", "2026-12-14", "in 3 days", "BridgeBio", "2026-10-02"] },
      { ticker: "SRRK", cells: ["PDUFA", "February 2027", "month only, the filing gave no day", "Scholar Rock", "2026-10-02"] },
    ]);
  });

  it("are read by the model as the same rows", () => {
    const r = { ok: true, summary: "1 dated FDA decision", data: { items: [{ kind: "generic", text: "1 dated FDA decision (whole market)." }, eventsTable([event({ daysAway: 1 })])] } };
    expect(itemsText(r)).toBe("1 dated FDA decision (whole market).\nStock | Event | Date | When | Company | Announced\nBBIO | PDUFA | 2026-12-14 | tomorrow | BridgeBio | 2026-10-02");
  });
});
