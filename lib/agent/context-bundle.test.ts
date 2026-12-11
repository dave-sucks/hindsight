import { returnPctOf } from "./context-bundle";

describe("returnPctOf", () => {
  it("is direction-aware — a short that fell is a gain", () => {
    expect(
      returnPctOf({ direction: "SHORT", avgCost: 100, closePrice: 90 }),
    ).toBe(10);
    expect(
      returnPctOf({ direction: "SHORT", avgCost: 91.325, closePrice: 96.16 }),
    ).toBe(-5.3);
  });

  it("reports a long correctly", () => {
    expect(
      returnPctOf({ direction: "LONG", avgCost: 53.36, closePrice: 66.2423 }),
    ).toBe(24.1);
  });

  it("returns null on missing or nonsense inputs", () => {
    expect(returnPctOf({ direction: "LONG", avgCost: 0, closePrice: 10 })).toBeNull();
    expect(returnPctOf({ direction: "LONG", avgCost: 10, closePrice: null })).toBeNull();
  });
});

import {
  formatTickerHistory,
  formatTickerHistoryShort,
  heldDaysOf,
  type TickerHistory,
} from "./context-bundle";

const noHistory: TickerHistory = {
  ticker: "AGIO",
  thesis: null,
  trades: [],
  otherSeatTrades: [],
  openPosition: null,
  otherSeatCoverage: [],
  loaded: true,
};

/** The reads' own time: a fixed day, so "days ago" and the year stay put. */
const NOW = new Date("2026-12-11T15:00:00Z");

describe("heldDaysOf", () => {
  it("counts calendar days, and returns null when either end is missing", () => {
    expect(heldDaysOf(new Date("2026-06-17"), new Date("2026-07-16"))).toBe(29);
    expect(heldDaysOf(null, new Date("2026-07-16"))).toBeNull();
    expect(heldDaysOf(new Date("2026-07-16"), null)).toBeNull();
  });
});

describe("formatTickerHistory", () => {
  it("renders nothing for a genuinely new name", () => {
    expect(formatTickerHistory(noHistory)).toBeNull();
  });

  it("renders nothing when the lookup FAILED — unread is not 'no history'", () => {
    // Asserting "no prior coverage" on a failed read would be a lie about a
    // name we may have lost money on.
    expect(formatTickerHistory({ ...noHistory, loaded: false })).toBeNull();
  });

  it("leads with our P&L on a name we traded, and carries the old belief", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "XENE",
      trades: [
        {
          analystName: null,
          openedAt: new Date("2026-07-17T15:00:00Z"),
          closedAt: new Date("2026-08-10T15:00:00Z"),
          heldDays: 24,
          entryPrice: 68.84,
          exitPrice: 62.98,
          quantity: 100,
          realizedPnlUSD: -586,
          returnPct: -8.5,
          outcome: "LOSS",
          closeReason: "MANUAL",
        },
        {
          analystName: null,
          openedAt: new Date("2026-06-17T15:00:00Z"),
          closedAt: new Date("2026-07-16T15:00:00Z"),
          heldDays: 29,
          entryPrice: 53.36,
          exitPrice: 66.24,
          quantity: 75,
          realizedPnlUSD: 966,
          returnPct: 24.1,
          outcome: "WIN",
          closeReason: "STOP",
        },
      ],
      thesis: {
        id: "th_1",
        status: "RETIRED",
        direction: "LONG",
        conviction: "HIGH",
        coreBelief: "XENE reaches $80–$100 within 12 months.",
        retiredReason: "SOLD",
        catalystDate: null,
        researchUpdatedAt: new Date("2026-08-04"),
        ended: {
          thesisId: "th_1", ticker: "XENE", status: "RETIRED", retiredReason: "SOLD", on: "2026-08-04T15:00:00.000Z", why: "The trial read out; the trade is done.",
          analyst: "Catalyst Event PM", closeThen: { date: "2026-08-03", close: 61.1 }, now: { price: 55, close: null }, spSince: 0.02,
        },
      },
    }, NOW)!;
    expect(out).toContain("We traded it before, 2 closed positions");
    // Each in the position writer's words (lib/agent/position-line.ts), as get_theses says a sale.
    expect(out).toContain("75 sh, bought Jun 17 at $53.36, sold Jul 16 at $66.24, made +$966 (+24.1%), held 29 days");
    expect(out).toContain("100 sh, bought Jul 17 at $68.84, sold Aug 10 at $62.98, lost $586 (-8.5%), held 24 days");
    // The ended thesis is its line, from the one function that writes it for get_theses too (TOOLS.md §2: one fact,
    // one writer): the day, the price then, why, the move since and the S&P since, with the id the tools take.
    expect(out).toContain('Our last thesis on it: XENE · sold Aug 4 at $61.10, Aug 3\'s close · Catalyst Event PM · "The trial read out; the trade is done." · now $55.00, −10.0% since; S&P +2.0% · id th_1.');
    expect(out).not.toContain("get_theses");
    // Plain sentences (expert review F2-5): no capitals.
    expect(out).not.toMatch(/WE |LAST THESIS/);
    // Who sold it, in the app's words: the floor's sale says so, and a sale the record calls MANUAL says nothing (an agent's own is saved so).
    expect(out).toContain("made +$966 (+24.1%), held 29 days, its floor sold it.");
    expect(out).not.toMatch(/by hand|profit line/);
    // The record only (expert review 2.4): the belief is on the stock's row, and no orders.
    expect(out).not.toContain("XENE reaches $80–$100");
    expect(out).not.toMatch(/Judge this name/);
  });

  it("surfaces a name we PASSED on but never traded — the case a position-derived list misses", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "NUVL",
      thesis: {
        id: "th_2",
        status: "PASSED",
        direction: null,
        conviction: null,
        coreBelief: null,
        retiredReason: null,
        catalystDate: null,
        researchUpdatedAt: null,
        ended: {
          thesisId: "th_2", ticker: "NUVL", status: "PASSED", retiredReason: null, on: "2026-11-12T15:00:00.000Z", why: "No entry: the base hasn't formed.",
          analyst: null, closeThen: { date: "2026-11-11", close: 90 }, now: { price: 99, close: "2026-12-09" }, spSince: -0.01,
        },
      },
    })!;
    // The pass's day, price and reason are its line (lib/agent/passed-line.ts), said here, not pointed at.
    expect(out).toContain('Our last thesis on it: NUVL · passed Nov 12 at $90.00, Nov 11\'s close · "No entry: the base hasn\'t formed." · $99.00 at Dec 9\'s close, +10.0% since; S&P −1.0% · id th_2.');
    expect(out).not.toContain("get_theses");
    expect(out).not.toContain("Say what is different now");
  });

  it("a dropped stock whose line couldn't be read says so, and writes no day or price of its own (TOOLS.md §2)", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "NWND",
      thesis: {
        id: "th_n", status: "RETIRED", direction: "LONG", conviction: "MEDIUM", coreBelief: null, retiredReason: "DROPPED", catalystDate: null,
        researchUpdatedAt: new Date("2026-11-25"),
      },
    })!;
    expect(out).toContain("Our last thesis on it: we stopped watching it (th_n); its day and prices couldn't be read.");
    expect(out).not.toMatch(/\$\d|Dec 3|as written then|get_theses/);
  });

  it("surfaces other seats on the account — a name is a name", () => {
    // AKAM cost Catalyst $396 and Momentum $675 independently, and neither
    // run could see the other's result.
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "AKAM",
      otherSeatTrades: [
        {
          analystName: "Momentum Breakout",
          openedAt: new Date("2026-04-06T15:00:00Z"),
          closedAt: new Date("2026-04-09T15:00:00Z"),
          heldDays: 3,
          entryPrice: 117.89,
          exitPrice: 109.86,
          quantity: 84,
          realizedPnlUSD: -675,
          returnPct: -6.8,
          outcome: "LOSS",
          closeReason: "STOP",
        },
      ],
      otherSeatCoverage: ["Secular Compounder (a holding)"],
    }, NOW)!;
    expect(out).toContain("Other analysts have traded it: Momentum Breakout: 84 sh, bought Apr 6 at $117.89, sold Apr 9 at $109.86, lost $675 (-6.8%), held 3 days");
    expect(out).toContain("Another analyst on this account covers it: Secular Compounder (a holding).");
    // Their results as facts; the reading is the analyst's.
    expect(out).not.toContain("evidence rather than a verdict");
    // Must not claim "we researched it without trading it" when other desks
    // demonstrably traded it — that reads as a contradiction.
    expect(out).not.toContain("without trading it");
    expect(out).not.toContain("This seat has never traded it");
  });

  it("says a thesis still open in the present, an agent's sale as the analyst's, and one day as a day", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "MU",
      trades: [
        { analystName: null, openedAt: new Date("2026-11-02T15:00:00Z"), closedAt: new Date("2026-11-03T15:00:00Z"), heldDays: 1, entryPrice: 100, exitPrice: 95, quantity: 50, realizedPnlUSD: -250, returnPct: -5, outcome: "LOSS", closeReason: "MANUAL", closeSource: "agent" },
      ],
      thesis: { id: "th_mu", status: "PROMOTED", direction: "LONG", conviction: "HIGH", coreBelief: "…", retiredReason: null, catalystDate: null, researchUpdatedAt: null },
    }, NOW)!;
    expect(out).toContain("lost $250 (-5.0%), held 1 day, the analyst sold it.");
    expect(out).toContain("Our thesis on it is promoted to live: long, conviction high.");
    expect(out).toContain("The full thesis (th_mu)");
  });

  it("says plainly when we hold it right now", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "SRRK",
      openPosition: { quantity: 93, avgCost: 53.895, openedAt: new Date("2026-08-13T15:00:00Z"), direction: "LONG" },
    }, NOW)!;
    expect(out).toContain("We hold 93 sh at $53.90; bought Aug 13, 120 days ago.");
  });

  it("says a short as the position writer says one everywhere", () => {
    const out = formatTickerHistory({ ...noHistory, ticker: "SRRK", openPosition: { quantity: 20, avgCost: 60, openedAt: new Date("2026-12-01T15:00:00Z"), direction: "SHORT" } }, NOW)!;
    expect(out).toContain("We hold 20 sh short at $60.00; bought Dec 1, 10 days ago.");
  });

  it("a sale whose record kept no shares says none, never 0 sh", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "MU",
      trades: [{ analystName: null, openedAt: new Date("2026-11-02T15:00:00Z"), closedAt: new Date("2026-11-03T15:00:00Z"), heldDays: 1, entryPrice: 100, exitPrice: 95, quantity: null, realizedPnlUSD: -250, returnPct: -5, outcome: "LOSS", closeReason: null }],
    }, NOW)!;
    expect(out).toContain("We traded it before, 1 closed position: bought Nov 2 at $100.00, sold Nov 3 at $95.00, lost $250, held 1 day.");
    expect(out).not.toContain("0 sh");
  });

  it("names the year of a sale from another year", () => {
    const out = formatTickerHistory({
      ...noHistory,
      ticker: "MU",
      trades: [
        { analystName: null, openedAt: new Date("2025-11-02T15:00:00Z"), closedAt: new Date("2025-11-03T15:00:00Z"), heldDays: 1, entryPrice: 100, exitPrice: 95, quantity: 50, realizedPnlUSD: -250, returnPct: -5, outcome: "LOSS", closeReason: null },
      ],
    }, NOW)!;
    expect(out).toContain("50 sh, bought Nov 2, 2025 at $100.00, sold Nov 3, 2025 at $95.00, lost $250 (-5.0%), held 1 day");
  });
});

describe("formatTickerHistoryShort", () => {
  it("is one line for the chat row, not the full paragraph", () => {
    const out = formatTickerHistoryShort({
      ...noHistory,
      ticker: "XENE",
      trades: [
        { analystName: null, openedAt: null, closedAt: null, heldDays: null, entryPrice: 53.36, exitPrice: null, realizedPnlUSD: 966, returnPct: 24.1, outcome: "WIN", closeReason: "STOP" },
        { analystName: null, openedAt: null, closedAt: null, heldDays: null, entryPrice: 68.84, exitPrice: null, realizedPnlUSD: -586, returnPct: -8.5, outcome: "LOSS", closeReason: "MANUAL" },
      ],
      otherSeatTrades: [
        { analystName: "PEAD Specialist", openedAt: null, closedAt: null, heldDays: null, entryPrice: 40, exitPrice: null, realizedPnlUSD: 74, returnPct: 9.7, outcome: "WIN", closeReason: "TARGET" },
      ],
      thesis: { id: "t", status: "RETIRED", direction: "LONG", conviction: "HIGH", coreBelief: "…", retiredReason: "SOLD", catalystDate: null, researchUpdatedAt: null },
    });
    expect(out).toBe(
      "Prior coverage: 2 prior trades +$380 net, 1 by another analyst, last thesis sold.",
    );
    expect(out!.length).toBeLessThan(120);
  });

  it("returns null for a name with no history", () => {
    expect(formatTickerHistoryShort(noHistory)).toBeNull();
  });
});
