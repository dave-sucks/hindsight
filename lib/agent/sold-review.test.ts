/**
 * sold-review.test.ts — SMMT, replayed from the real row (DAV-240).
 *
 * Thesis cmtc1kp7o000l04ikm6kf9h1b, position cmtiwz2ua000704l7l0z60jfl.
 * Sold 2026-09-21 15:18:44Z at $16.9232 for +$1,157.94 (+17.9%) on a
 * protective stop, eight weeks before the November 14 PDUFA it was bought
 * for. status RETIRED, retiredReason SOLD, horizon CATALYST, catalystDate
 * 2026-11-14 — still ahead. Nothing watched it.
 *
 * The two rows that landed after the close (CLOSED at .537, PROPOSAL_APPROVED
 * at .852) are the close's own bookkeeping, not an answer — which is exactly
 * the trap a naive "any update since the close" check falls into.
 */
import { saleAnswered, sinceSaleLine, soldByWords, soldReview } from "./sold-review";
import { situationText } from "./situation-skills";

const SMMT = {
  ticker: "SMMT",
  status: "RETIRED",
  retiredReason: "SOLD",
  closedAt: new Date("2026-09-21T15:18:44.281Z"),
  closeReason: "STOP",
  // The sold position: 450 shares bought at $14.35, all sold at $16.92.
  sale: { quantity: 450, avgCost: 14.3499, openedAt: null, closedAt: new Date("2026-09-21T15:18:44.281Z"), closePrice: 16.9232, realizedPnl: 1157.94 },
  catalystDate: new Date("2026-11-14T00:00:00Z"),
  answered: false,
  now: new Date("2026-09-22T12:00:00Z"),
};

describe("SMMT — the one review a sold stock gets", () => {
  const r = soldReview(SMMT)!;

  it("is on the next run's list with the sale's own numbers", () => {
    expect(r.soldOn).toBe("2026-09-21");
    expect(r.daysAgo).toBe(0);
    expect(r.text).toContain("Sold 450 sh Sep 21 at $16.92, made +$1,158 (+17.9%); its floor sold it.");
  });

  it("says nothing of the belief: the analyst's words on the sale are in Activity", () => {
    expect(r.text).not.toContain("belief");
  });

  it("names the catalyst it was bought for and still has ahead", () => {
    expect(r.text).toContain("Its catalyst is still ahead — 2026-11-14.");
  });

  it("is the sale's facts alone; the answers are the just-sold skill's", () => {
    expect(r.text).toBe("Sold 450 sh Sep 21 at $16.92, made +$1,158 (+17.9%); its floor sold it. Its catalyst is still ahead — 2026-11-14.");
    expect(situationText("SOLD_ONE_REVIEW", false)).toContain("watch it again with a buy");
    expect(situationText("SOLD_ONE_REVIEW", false)).toContain("or let it go.");
  });
});

describe("what clears it, and what never raises it", () => {
  it("a run that answered — any review, update or status change after the close", () => {
    expect(soldReview({ ...SMMT, answered: true })).toBeNull();
  });

  it("a sale older than the window is not this run's question", () => {
    expect(soldReview({ ...SMMT, now: new Date("2026-10-10T12:00:00Z") })).toBeNull();
    // 14 days to the hour is still in.
    expect(soldReview({ ...SMMT, now: new Date("2026-10-05T12:00:00Z") })).not.toBeNull();
  });

  it("a dropped or invalidated thesis is not a sale", () => {
    expect(soldReview({ ...SMMT, retiredReason: "DROPPED" })).toBeNull();
    expect(soldReview({ ...SMMT, retiredReason: "INVALIDATED" })).toBeNull();
  });

  it("a live thesis is not a sale", () => {
    expect(soldReview({ ...SMMT, status: "WATCHING", retiredReason: null })).toBeNull();
    expect(soldReview({ ...SMMT, status: "HOLDING", retiredReason: null })).toBeNull();
  });
});

describe("what counts as a run's answer to a sale (saleAnswered)", () => {
  const closed = new Date("2026-09-21T15:18:44Z");
  const at = (ms: number) => new Date(closed.getTime() + ms);
  it("a note, review or status change written after the close", () => {
    expect(saleAnswered(closed, [{ timestamp: at(3_600_000), fieldChanges: { note: "Keep watching." }, run: { parameters: { runMode: "MORNING_PLAN" } } }])).toBe(true);
  });
  it("not the close's own bookkeeping in the same second", () => {
    expect(saleAnswered(closed, [{ timestamp: at(600), fieldChanges: {} }])).toBe(false);
  });
  it("not an Auto trade's write-up landing after the sale, nor a change saved with no note", () => {
    expect(saleAnswered(closed, [{ timestamp: at(90_000), fieldChanges: {}, run: { parameters: { autoTrade: true } } }])).toBe(false);
    expect(saleAnswered(closed, [{ timestamp: at(90_000), fieldChanges: { noNote: true } }])).toBe(false);
  });
  it("a real answer after the write-up still counts", () => {
    expect(
      saleAnswered(closed, [
        { timestamp: at(7_200_000), run: { parameters: { runMode: "MORNING_PLAN" } } },
        { timestamp: at(90_000), run: { parameters: { autoTrade: true } } },
      ]),
    ).toBe(true);
  });
  it("nothing written: no answer", () => {
    expect(saleAnswered(closed, [])).toBe(false);
  });
});

describe("the sale's facts, in the shapes they come in", () => {
  it("a loss reads as a loss", () => {
    expect(
      soldReview({ ...SMMT, sale: { ...SMMT.sale, realizedPnl: -412.5 } })!.text,
    ).toContain("Sold 450 sh Sep 21 at $16.92, lost $413 (-6.4%); its floor sold it.");
  });

  it("a trimmed position's percent is of all its buys paid, not of the last shares sold", () => {
    // 450 bought, 225 trimmed earlier: the closing sale sold 225, and the dollars are both sales'.
    expect(
      soldReview({ ...SMMT, sale: { ...SMMT.sale, quantity: 225, cost: 6457.46 } })!.text,
    ).toContain("Sold 225 sh Sep 21 at $16.92, made +$1,158 (+17.9%); its floor sold it.");
  });

  it("a catalyst already past is not called ahead", () => {
    expect(
      soldReview({ ...SMMT, catalystDate: new Date("2026-08-01T00:00:00Z") })!.text,
    ).not.toContain("catalyst is still ahead");
  });

  it("a sale with no position numbers still says when", () => {
    const bare = soldReview({
      ...SMMT,
      sale: null,
      closeReason: null,
      catalystDate: null,
    })!;
    expect(bare.text).toBe("Sold Sep 21.");
  });

  it("the day it sold, by date, whenever the review comes", () => {
    expect(soldReview({ ...SMMT, now: new Date("2026-09-26T12:00:00Z") })!.text).toContain("Sold 450 sh Sep 21");
    expect(soldReview({ ...SMMT, now: new Date("2026-09-26T12:00:00Z") })!.daysAgo).toBe(4);
  });
});

// Expert review 3.5-7: KEYS on Dec 3 read "Sold 3 days ago … on a manual": not who sold it, nor whether the sale was right.
describe("who sold it, and what it has done since (expert review 3.5-7)", () => {
  it("says who or what sold it in plain words", () => {
    expect(soldByWords("MANUAL", "user")).toBe("you sold it");
    expect(soldByWords("STOP", "price_monitor")).toBe("its floor sold it");
    expect(soldByWords("STOP", "agent")).toBe("its floor sold it");
    expect(soldByWords("TARGET", "price_monitor")).toBe("a sale trigger took the profit");
    expect(soldByWords("MANUAL", "agent")).toBe("the analyst sold it");
    expect(soldByWords(null, null)).toBeNull();
  });

  const keysSold = new Date("2026-11-30T16:10:00Z");
  const keys = { asOf: "2026-12-02", closes: [281, 290.1, 298.93], dates: ["2026-11-27", "2026-12-01", "2026-12-02"] };
  const spy = { asOf: "2026-12-02", closes: [600, 598, 604.8], dates: ["2026-11-27", "2026-12-01", "2026-12-02"] };

  it("KEYS: the stock from the sale price, the S&P from its close before the sale, to the last close", () => {
    expect(sinceSaleLine({ soldAt: keysSold, exitPrice: 288.54, stock: keys, spy })).toBe(
      "Since: the stock +3.6% from the sale price, the S&P +0.8% from its Nov 27 close (to the Dec 2 close).",
    );
    const sale = { quantity: 25, avgCost: 289.74, openedAt: null, closedAt: keysSold, closePrice: 288.54, realizedPnl: -30 };
    const r = soldReview({ ...SMMT, ticker: "KEYS", closedAt: keysSold, closeReason: "MANUAL", closeSource: "user", sale, catalystDate: null, stockCloses: keys, spyCloses: spy, now: new Date("2026-12-03T14:00:00Z") })!;
    expect(r.text).toBe("Sold 25 sh Nov 30 at $288.54, lost $30 (-0.4%); you sold it. Since: the stock +3.6% from the sale price, the S&P +0.8% from its Nov 27 close (to the Dec 2 close).");
  });

  it("nothing since when no session has closed after the sale, or the closes are missing", () => {
    expect(sinceSaleLine({ soldAt: new Date("2026-12-02T16:00:00Z"), exitPrice: 288.54, stock: keys, spy })).toBeNull();
    expect(sinceSaleLine({ soldAt: keysSold, exitPrice: 288.54, stock: null, spy })).toBeNull();
    // Old snapshots carry no dates: the stock alone.
    expect(sinceSaleLine({ soldAt: keysSold, exitPrice: 288.54, stock: keys, spy: { ...spy, dates: undefined } })).toBe("Since: the stock +3.6% from the sale price (to the Dec 2 close).");
  });
});
