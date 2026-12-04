/**
 * system-prompt.sold-review.test.ts — the built daily-run prompt tells the
 * run what `sold_to_review` is and what it owes each row (DAV-240).
 *
 * Same shape as system-prompt.capacity.test.ts, and for the same reason: a
 * block `get_theses` returns that the prompt never names is decoration. The
 * run reads the book paragraph to learn what is in the response; a list it
 * was never told about is a list it walks past.
 *
 * SMMT is the live case — sold 2026-09-21 at $16.92 for +$1,157.94 on a
 * protective stop, eight weeks before the November 14 PDUFA it was bought
 * for. 163 stocks sold, 9 ever back on the watchlist.
 */
import { morningRunSent } from "@/lib/agent/__fixtures__/morning-run-sent";
import type { RunInput } from "./run-input";
import { situationText } from "./situation-skills";

const runInput = () =>
  ({
    portfolio: {
      cash: 31000, buyingPower: 62000, portfolioValue: 100000, positions: [],
      exposure: { long: 0, short: 0, net: 0, utilizationPct: 0 },
    },
    watchlist: [], activeTheses: [],
    triggersFiredSinceLastRun: [], triggersMatchingNow: [],
    earnings: { reportingSoon: [], justReported: [] },
    filings: { recent: [] },
  }) as unknown as RunInput;

const prompt = () =>
  morningRunSent(
    { name: "Catalyst Event PM", tradeSize: 14000, maxOpenPositions: 6 },
    runInput(),
  );

describe("the built prompt names the sold-stock review; the answers arrive as guidance", () => {
  it("names the block get_theses returns, and says every entry is work today", () => {
    const p = prompt();
    expect(p).toContain("`sold_to_review`");
    expect(p).toContain("every `sold_to_review` entry");
  });

  it("the four answers are the just-sold skill's; how one is put back on watch is the run's own instructions", () => {
    const g = situationText("SOLD_ONE_REVIEW", false);
    expect(g).toContain("watch it again with a buy priced off today's chart");
    expect(g).toContain("watch it again on a review clock");
    expect(g).toContain("watch it again with nothing set, which costs nothing");
    expect(g).toContain("or let it go.");
    expect(g).toContain("The sale's price, date and reason come with the stock, with what it and the S&P have done since.");
    expect(prompt()).toContain("- On a stock just sold: watch it again (`watch_again`) and set what brings it back, or let it go.");
  });

  it("the prompt no longer carries its own copy", () => {
    expect(prompt()).not.toContain("keep watching on a review cadence");
  });

  // The paragraph it sits in still has to say what it said before.
  it("leaves the rest of the book paragraph intact", () => {
    const p = prompt();
    expect(p).toContain("The rows under `theses` and every `sold_to_review` entry.");
    expect(p).toContain("The other lines are quiet stocks, not today's work.");
    expect(p).toContain("`guidance`");
  });
});
