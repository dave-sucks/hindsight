/**
 * system-prompt.sold-review.test.ts — the built daily-run prompt tells the
 * run that a stock just sold is on its work list, and what it owes it (DAV-240).
 *
 * Same shape as system-prompt.capacity.test.ts, and for the same reason: a
 * block `get_stocks` returns that the prompt never names is decoration. The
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
  it("says every stock sold that no run has answered is work today, in plain words and with no field name (expert review F1-20)", () => {
    const p = prompt();
    expect(p).toContain("Every stock shown in a situation, each as a row, a stock just sold among them.");
    expect(p).not.toMatch(/`sold_to_review`|`theses`|`guidance`/);
  });

  it("the four answers are the just-sold skill's; how one is put back on watch is the tool's own words, and the run's instructions list no tools", () => {
    const g = situationText("SOLD_ONE_REVIEW", false);
    expect(g).toContain("watch it again with a buy priced off today's chart");
    expect(g).toContain("watch it again on a review clock");
    expect(g).toContain("watch it again with nothing set, which costs nothing");
    expect(g).toContain("or let it go.");
    expect(g).toContain("The sale's price, date and reason come with the stock, with what it and the S&P have done since.");
    expect(prompt()).not.toMatch(/- On a stock just sold:|`watch_again`/);
  });

  it("the prompt no longer carries its own copy", () => {
    expect(prompt()).not.toContain("keep watching on a review cadence");
  });

  // The paragraph it sits in still has to say what it said before.
  it("leaves the rest of the book paragraph intact", () => {
    const p = prompt();
    // Since Dec 10 (TOOLS.md PR 7) the list's reads come first, in one call each; each stock is still finished before the next.
    expect(p).toContain("Then take the stocks one at a time, and finish each, its decision and its note, before the next: each situation's text says what to find out and what can follow.");
    expect(p).toContain("Answer every one of them: move it onto the playbook of yours that fits what it is doing now,");
  });
});
