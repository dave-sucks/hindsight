/**
 * The portfolio snapshot: the one set of numbers the digest and the agents
 * read. Stand-in amounts (lib/agent/__fixtures__/portfolio-snapshot-standin.ts).
 */
import { betaLine, buildSnapshot, firstSentence, snapshotText, type SnapshotTrade } from "./snapshot";
import { STANDIN_INPUTS, STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";

const fill = (side: "BUY" | "SELL", ticker: string, shares: number, price: number, prevClose: number | null = 100): SnapshotTrade => ({
  at: "2026-11-11T15:00:00.000Z",
  side,
  ticker,
  shares,
  price,
  prevClose,
  analyst: null,
});
/** One stock, its shares now and its price, with that day's fills: the day of the whole snapshot. */
const dayOf = (sharesNow: number, price: number | null, trades: SnapshotTrade[]) =>
  buildSnapshot({
    ...STANDIN_INPUTS,
    holdings: sharesNow ? [{ ticker: "XYZ", shares: sharesNow, avgCost: 90, price, prevClose: 100, analyst: null }] : [],
    trades,
  }).dayChange?.dollars ?? null;

describe("the portfolio snapshot's numbers", () => {
  it("values the account at its prices: cash plus every holding", () => {
    // 40,000 + 100 × 250 + 50 × 300
    expect(STANDIN_SNAPSHOT.value).toBe(80_000);
    expect(STANDIN_SNAPSHOT.holdings.map((h) => [h.ticker, h.value, Number(h.share!.toFixed(2))])).toEqual([
      ["AAA", 25_000, 31.25],
      ["BBB", 15_000, 18.75],
    ]);
  });

  it("the day is each holding's move from the prior close; since started is value less the money put in", () => {
    // AAA +10 × 100, BBB −10 × 50
    expect(STANDIN_SNAPSHOT.dayChange!.dollars).toBe(500);
    expect(STANDIN_SNAPSHOT.dayChange!.pct).toBeCloseTo((500 / 79_500) * 100, 6);
    expect(STANDIN_SNAPSHOT.lifetime).toEqual({ dollars: -20_000, pct: -20, contributed: 100_000 });
    const bbb = STANDIN_SNAPSHOT.holdings.find((h) => h.ticker === "BBB")!;
    expect(bbb.sinceBought).toEqual({ dollars: -5_000, pct: -25 });
    expect(bbb.dayDollars).toBe(-500);
    expect(bbb.move).toBeCloseTo((-10 / 310) * 100, 6);
  });

  // Each case from the review of #953, worked by hand: shares now × price − shares at the open × prior close − buys + sales.
  it.each<[string, number, number | null, SnapshotTrade[], number]>([
    ["an add to a stock held overnight: 100 held, 50 more at $110, close $112", 150, 112, [fill("BUY", "XYZ", 50, 110)], 1_300],
    ["two buys the same day: 50 at $100 and 50 at $120, close $120", 100, 120, [fill("BUY", "XYZ", 50, 100), fill("BUY", "XYZ", 50, 120)], 1_000],
    ["bought and sold out the same day: 100 at $110, all sold at $115", 0, null, [fill("BUY", "XYZ", 100, 110), fill("SELL", "XYZ", 100, 115)], 500],
    ["bought, then half sold the same day: 100 at $110, 50 sold at $115, close $112", 50, 112, [fill("BUY", "XYZ", 100, 110), fill("SELL", "XYZ", 50, 115)], 350],
    ["sold out of a stock held overnight: 20 sold at $105", 0, null, [fill("SELL", "XYZ", 20, 105)], 100],
  ])("%s", (_case, sharesNow, price, trades, want) => {
    expect(dayOf(sharesNow, price, trades)).toBeCloseTo(want, 6);
  });

  it("a short's day and since bought have the dollars' sign", () => {
    const s = buildSnapshot({ ...STANDIN_INPUTS, holdings: [{ ticker: "SHT", shares: -10, avgCost: 100, price: 95, prevClose: 100, analyst: null }] });
    const sht = s.holdings[0];
    expect(sht.dayDollars).toBe(50);
    expect(sht.sinceBought).toEqual({ dollars: 50, pct: 5 });
    expect(snapshotText(s)).toContain("- SHT: 10 shares short at $95.00");
  });

  it("a stock with no trade that day is flat, and says so", () => {
    const s = buildSnapshot({ ...STANDIN_INPUTS, holdings: [{ ticker: "HLT", shares: 10, avgCost: 50, price: 60, prevClose: 60, noTradeThatDay: true, analyst: null }] });
    expect(s.dayChange!.dollars).toBe(0);
    expect(snapshotText(s)).toContain("· day no trade on Wed, Nov 11 ·");
  });

  it("a holding with no price is valued at the broker's figure, named, and leaves the day unknown", () => {
    const s = buildSnapshot({ ...STANDIN_INPUTS, holdings: [...STANDIN_INPUTS.holdings, { ticker: "EEE", shares: 10, avgCost: 50, price: null, prevClose: null, brokerValue: 480, analyst: null }] });
    expect(s.value).toBe(80_480);
    expect(s.dayChange).toBeNull();
    expect(s.unpriced).toEqual(["EEE"]);
    expect(snapshotText(s)).toContain("No price for EEE: valued at the broker's figure, so the value is not exact.");
  });

  it("a fill with no recorded price leaves the day unknown, never a made-up figure", () => {
    expect(buildSnapshot({ ...STANDIN_INPUTS, unrecordedFills: ["AAA"] }).dayChange).toBeNull();
  });

  it("no money put in that can be read: since started says so", () => {
    expect(buildSnapshot({ ...STANDIN_INPUTS, contributed: null }).lifetime).toBeNull();
  });
});

describe("the snapshot's text", () => {
  const text = snapshotText(STANDIN_SNAPSHOT);

  it("reads as the account, the holdings, the day's trades and the proposals waiting", () => {
    expect(text.split("\n")).toEqual([
      "The account, Wed, Nov 11 at the close",
      "Value $80,000.00 · cash $40,000.00 (50.0% of the account)",
      "Wed, Nov 11: +0.6% (+$500) · since the start: −20.0% (−$20,000) on $100,000 put in",
      "",
      "Holdings (2), largest first:",
      "- AAA: 100 shares at $250.00 = $25,000 (31.3%) · day +4.2% (+$1,000) · since bought at $200.00: +25.0% (+$5,000) · Analyst One",
      "- BBB: 50 shares at $300.00 = $15,000 (18.8%) · day −3.2% (−$500) · since bought at $400.00: −25.0% (−$5,000) · Analyst Two",
      "",
      "By sector and industry (GICS), largest first:",
      "- Not classified yet: AAA, BBB",
      "",
      "Bought or sold on Wed, Nov 11: nothing.",
      "",
      "Waiting for the owner's approval (proposals, not trades, until approved):",
      // A waiting trade in the stock row's words: when and at what price it was placed, the move since; a sale also its first on the holding (expert review 2.5-8).
      '- BBB: sell 50 sh, placed Nov 11 09:40 ET at $305.00: -1.6% since, $250 less on these shares; first proposed Oct 20 at $340.00, 9 sales proposed since: -11.8% since, $2,000 less on these shares · Analyst Two. Its reason: "BBB closed under your sell line again, and I proposed selling all 50 shares."',
      '- CCC: buy 10 sh, placed Nov 11 09:35 ET at $120.40: +0.5% since, $6 more on these shares · Analyst One. Its reason: "CCC crossed your buy level after a strong quarter."',
    ]);
  });

  it("read for one analyst (its morning run), another analyst's holding and waiting trade are a short line each; its own stay whole (expert review F1-27)", () => {
    const mine = snapshotText(STANDIN_SNAPSHOT, "Analyst One").split("\n");
    const all = text.split("\n");
    // The account's own lines, the sectors and the day's trades are the same for every reader.
    expect(mine.slice(0, 4)).toEqual(all.slice(0, 4));
    expect(mine[4]).toBe("Holdings (2), largest first; another analyst's in brief:");
    expect(mine[5]).toBe(all[5]);
    expect(mine[6]).toBe("- BBB: 18.8% of the account · day −3.2% · since bought −25.0% · Analyst Two");
    // What waits on another analyst's stock is still said, with whose it is: its reason is that analyst's.
    expect(mine.find((l) => l.startsWith("- BBB: sell"))).toBe("- BBB: sell 50 sh · Analyst Two");
    expect(mine.find((l) => l.startsWith("- CCC: buy"))).toBe(all.find((l) => l.startsWith("- CCC: buy")));
    // The other analyst reads the mirror of it, and a read for no analyst (the chat, the Portfolio Manager, the digest) is whole.
    expect(snapshotText(STANDIN_SNAPSHOT, "Analyst Two")).toContain("- AAA: 31.3% of the account · day +4.2% · since bought +25.0% · Analyst One");
    expect(snapshotText(STANDIN_SNAPSHOT, null)).toBe(text);
    // A stock two analysts hold names both: each reads it in full.
    const shared = { ...STANDIN_SNAPSHOT, holdings: STANDIN_SNAPSHOT.holdings.map((h) => (h.ticker === "BBB" ? { ...h, analyst: "Analyst Two, Analyst One" } : h)) };
    for (const who of ["Analyst One", "Analyst Two"]) expect(snapshotText(shared, who)).toContain("- BBB: 50 shares at $300.00 = $15,000 (18.8%)");
    expect(snapshotText(shared, "Analyst Three")).toContain("- BBB: 18.8% of the account · day −3.2% · since bought −25.0% · Analyst Two, Analyst One");
  });

  it("a stock traded that day gives the stock's move and what the shares made, labelled", () => {
    const s = buildSnapshot({ ...STANDIN_INPUTS, trades: [fill("BUY", "AAA", 50, 245, 240)], holdings: [{ ...STANDIN_INPUTS.holdings[0], shares: 150 }, STANDIN_INPUTS.holdings[1]] });
    expect(snapshotText(s)).toContain("day the stock +4.2%, these shares +$1,250 with that day's buys and sales");
  });

  it("carries no ids, no run logs and no borrowing money", () => {
    expect(text).not.toMatch(/\b(run|thesis|analyst):|cm[a-z0-9]{20,}|status COMPLETE|buying power|idle cash/i);
  });

  it("in the session it says the time and that the prices are live", () => {
    const live = snapshotText(buildSnapshot({ ...STANDIN_INPUTS, live: true, at: "2026-11-11T19:14:00.000Z" }));
    expect(live.split("\n")[0]).toBe("The account, Wed, Nov 11, 2:14 PM ET (market open, latest prices)");
    expect(live.split("\n")[2]).toMatch(/^Today: /);
  });

  it("says a waiting reason by its first sentence (docs/plans/TOOLS.md, PR 2)", () => {
    const note =
      "Palantir is bouncing today, but the stock is still being repriced after earnings because bookings slowed even as revenue and guidance went up, and I would hold rather than approve the sale. The company did raise full-year guidance and U.S. commercial revenue grew again, which keeps the reason we own it intact for now.";
    const s = snapshotText(buildSnapshot({ ...STANDIN_INPUTS, waiting: [{ ...STANDIN_INPUTS.waiting[0], note }] }));
    expect(s).toContain('Its reason: "Palantir is bouncing today, but the stock is still being repriced after earnings because bookings slowed even as revenue and guidance went up, and I would hold rather than approve the sale."');
  });

  it("never ends the first sentence inside an abbreviation", () => {
    const note = "The company raised full-year guidance and U.S. commercial revenue grew again, which keeps the reason we own it intact. Hold.";
    const s = snapshotText(buildSnapshot({ ...STANDIN_INPUTS, waiting: [{ ...STANDIN_INPUTS.waiting[0], note }] }));
    expect(s).toContain('Its reason: "The company raised full-year guidance and U.S. commercial revenue grew again, which keeps the reason we own it intact."');
    expect(firstSentence("Constellation is the largest U.S. nuclear generator. A second sentence.")).toBe("Constellation is the largest U.S. nuclear generator.");
  });

  it("skips a month, a company's suffix and an initial, and ends at an acronym (ER-141)", () => {
    expect(firstSentence("The trial reads out on Oct. 14, per the filing. A second sentence.")).toBe("The trial reads out on Oct. 14, per the filing.");
    expect(firstSentence("Apple Inc. and J. Smith agree. More.")).toBe("Apple Inc. and J. Smith agree.");
    expect(firstSentence("Approval came from the FDA. The stock rose.")).toBe("Approval came from the FDA.");
  });
});

describe("the holdings by sector and industry (expert review 1.14-4)", () => {
  const withPlaces = (codes: Array<string | null>) =>
    buildSnapshot({
      ...STANDIN_INPUTS,
      holdings: [
        { ...STANDIN_INPUTS.holdings[0], gics: codes[0] },
        { ...STANDIN_INPUTS.holdings[1], gics: codes[1] },
        { ticker: "CCC", shares: 20, avgCost: 100, price: 250, prevClose: 250, analyst: null, gics: codes[2] },
      ],
    });

  it("gives each sector's share with its industries under it and their stocks, largest first", () => {
    // AAA 25,000 (semis) + CCC 5,000 (software) of 85,000; BBB 15,000 (electric utilities).
    const text = snapshotText(withPlaces(["45301020", "55101010", "45103010"]));
    expect(text).toContain(
      [
        "By sector and industry (GICS), largest first:",
        "- Information Technology: 35.3% of the account",
        "  - Semiconductors & Semiconductor Equipment: 29.4% of the account · AAA",
        "  - Software: 5.9% of the account · CCC",
        "- Utilities: 17.6% of the account",
        "  - Electric Utilities: 17.6% of the account · BBB",
      ].join("\n"),
    );
  });

  it("lists a holding not classified yet apart", () => {
    expect(snapshotText(withPlaces(["45301020", null, null]))).toContain("- Not classified yet: BBB, CCC");
  });
});

describe("how hard the account swings with the market (expert review 1.14-5)", () => {
  it("weighs each holding's beta by its value, over the account and over the stocks alone", () => {
    // AAA 25,000 at 2.0 and BBB 15,000 at 1.0, of an 85,000 account: 65,000 / 85,000 = 0.76; / 40,000 = 1.63.
    const s = buildSnapshot({ ...STANDIN_INPUTS, holdings: [{ ...STANDIN_INPUTS.holdings[0], beta: 2 }, { ...STANDIN_INPUTS.holdings[1], beta: 1 }] });
    expect(betaLine(s)).toBe("The account moves about 0.8% for each 1% the S&P moves (the stocks alone 1.6%), from each holding's last 90 trading days.");
    expect(snapshotText(s)).toContain("· Analyst Two\nThe account moves about 0.8%");
  });

  it("names a holding without one, and says nothing when none has one", () => {
    const s = buildSnapshot({ ...STANDIN_INPUTS, holdings: [{ ...STANDIN_INPUTS.holdings[0], beta: 2 }, { ...STANDIN_INPUTS.holdings[1], beta: null }] });
    expect(betaLine(s)).toContain("Left out, with too little history: BBB.");
    expect(betaLine(buildSnapshot(STANDIN_INPUTS))).toBeNull();
  });
});
