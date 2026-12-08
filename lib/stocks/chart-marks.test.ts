import { chartMarks, placeMarks } from "@/lib/stocks/chart-marks";

// Made-up orders: no counts or prices from the account.
const order = (o: { side: "BUY" | "SELL"; intent: string; status: string; quantity: number; at: string; price?: number | null }) => ({ direction: "LONG", price: null, ...o });

describe("the trades on the price chart", () => {
  it("a fill is a filled circle that says what it did", () => {
    const marks = chartMarks([
      order({ side: "BUY", intent: "OPEN", status: "FILLED", quantity: 12, at: "2026-10-05T15:06:00Z", price: 100 }),
      order({ side: "BUY", intent: "ADD", status: "FILLED", quantity: 6, at: "2026-10-20T17:15:00Z", price: 104 }),
      order({ side: "SELL", intent: "PARTIAL_CLOSE", status: "FILLED", quantity: 1, at: "2026-10-27T17:15:00Z", price: 110 }),
    ]);
    expect(marks.map((m) => [m.label, m.side, m.filled])).toEqual([
      ["Bought: 12 shares", "buy", true],
      ["Added: 6 shares", "buy", true],
      ["Trimmed: 1 share", "sell", true],
    ]);
  });

  it("a proposal that never filled is an outlined circle that says how it ended", () => {
    const [m] = chartMarks([order({ side: "BUY", intent: "OPEN", status: "WITHDRAWN", quantity: 9, at: "2026-10-09T14:40:00Z", price: 50 })]);
    expect(m).toMatchObject({ label: "Buy proposed: 9 shares, withdrawn", side: "buy", filled: false, price: 50 });
  });

  it("a sale proposed day after day is one circle at its first, with how many times", () => {
    const days = ["2026-10-01", "2026-10-02", "2026-10-05"].map((d) => order({ side: "SELL", intent: "CLOSE", status: "EXPIRED", quantity: 8, at: `${d}T18:35:00Z` }));
    const marks = chartMarks(days);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ at: "2026-10-01T18:35:00Z", filled: false, label: "Sell proposed 3 times, Oct 1 to Oct 5" });
  });

  it("a fill ends a run, and a waiting proposal is its own circle", () => {
    const marks = chartMarks([
      order({ side: "SELL", intent: "CLOSE", status: "EXPIRED", quantity: 8, at: "2026-10-06T14:35:00Z" }),
      order({ side: "BUY", intent: "ADD", status: "FILLED", quantity: 4, at: "2026-10-13T17:15:00Z" }),
      order({ side: "SELL", intent: "CLOSE", status: "WITHDRAWN", quantity: 12, at: "2026-10-16T17:17:00Z" }),
      order({ side: "SELL", intent: "CLOSE", status: "AWAITING_APPROVAL", quantity: 12, at: "2026-10-21T14:30:00Z" }),
    ]);
    expect(marks.map((m) => m.label)).toEqual(["Sell proposed: 8 shares, expired", "Added: 4 shares", "Sell proposed: 12 shares, withdrawn", "Sell proposed: 12 shares"]);
  });

  it("a move to another analyst is no trade and draws nothing", () => {
    expect(chartMarks([order({ side: "BUY", intent: "MOVE", status: "APPROVED", quantity: 5, at: "2026-10-09T19:05:00Z" })])).toEqual([]);
  });
});

describe("placing a trade on its candle", () => {
  const days = [
    { date: "2026-12-02", close: 80 },
    { date: "2026-12-03", close: 82 },
    { date: "2026-12-04", close: 90 },
  ];

  it("on daily candles: its ET day, at its price, or the day's close when none was kept", () => {
    const placed = placeMarks(
      [
        // 7:30 PM ET on Dec 3 is Dec 4 in UTC, still Dec 3 in New York.
        { at: "2026-12-04T00:30:00Z", price: 81 },
        { at: "2026-12-04T14:40:00Z", price: null },
        { at: "2026-11-20T15:00:00Z", price: 70 },
      ],
      days,
    );
    expect(placed.map((p) => [p.key, p.y])).toEqual([
      ["2026-12-03", 81],
      ["2026-12-04", 90],
    ]);
  });

  it("a run that began before the range sits on its first proposal in view", () => {
    // Sixty days of daily sale proposals, seen on a month: the circle is on the month's first one, not dropped.
    const month = Array.from({ length: 22 }, (_, i) => ({ date: `2026-11-${String(i + 6).padStart(2, "0")}`, close: 100 - i }));
    const run = Array.from({ length: 60 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 9, 8 + i, 15));
      return order({ side: "SELL", intent: "CLOSE", status: "EXPIRED", quantity: 7, at: d.toISOString() });
    });
    const marks = chartMarks(run);
    expect(marks).toHaveLength(1);
    const placed = placeMarks(marks, month);
    expect(placed.map((p) => [p.key, p.y, p.label])).toEqual([["2026-11-06", 100, "Sell proposed 60 times, Oct 8 to Dec 6"]]);
  });

  it("on hourly candles: the bar that began by its time", () => {
    const hours = [
      { date: "2026-12-04T14:30:00Z", close: 88 },
      { date: "2026-12-04T15:30:00Z", close: 91 },
    ];
    expect(placeMarks([{ at: "2026-12-04T14:40:00Z", price: 89 }], hours).map((p) => p.key)).toEqual(["2026-12-04T14:30:00Z"]);
  });
});
