import { reviewProblem, type Review } from "./thesis-review";

const base: Review = {
  verdict: "UNCHANGED",
  convictionFrom: "MEDIUM",
  convictionTo: undefined,
  convictionReason: "The orders came in.",
  outlookFrom: "BULLISH",
  outlookTo: undefined,
  outlookReason: "The price reached the Street's average.",
  hasView: true,
};
const ok = (r: Partial<Review>) => expect(reviewProblem({ ...base, ...r })).toBeNull();
const refused = (r: Partial<Review>, says: string) => expect(reviewProblem({ ...base, ...r })).toContain(says);

describe("how a review of a thesis ends", () => {
  it("needs one of the four verdicts", () => {
    refused({ verdict: undefined }, "End the note with its verdict");
    refused({ verdict: "HOLD" }, "End the note with its verdict");
    ok({ verdict: "unchanged" });
  });

  it("the verdict is one word: the note says what happened", () => {
    ok({ verdict: "WEAKER" });
    ok({ verdict: "BROKEN" });
  });

  it("conviction rises only on stronger and falls only on weaker or broken; unchanged never moves it", () => {
    refused({ verdict: "UNCHANGED", convictionTo: "LOW" }, "falls only on a WEAKER or BROKEN");
    refused({ verdict: "UNCHANGED", convictionTo: "HIGH" }, "rises only on a STRONGER");
    refused({ verdict: "WEAKER", convictionTo: "HIGH" }, "rises only on a STRONGER");
    ok({ verdict: "STRONGER", convictionTo: "HIGH" });
    ok({ verdict: "WEAKER", convictionTo: "LOW" });
    // A verdict doesn't have to move it, and the same level sent again is no change.
    ok({ verdict: "STRONGER", convictionFrom: "HIGH" });
    ok({ verdict: "UNCHANGED", convictionFrom: "HIGH", convictionTo: "HIGH" });
    // A first conviction, on a stock that had none, is not a move.
    ok({ verdict: "UNCHANGED", convictionFrom: null, convictionTo: "MEDIUM" });
  });

  it("outlook may change on any verdict: a rally turns bullish into neutral with the thesis unchanged", () => {
    ok({ verdict: "UNCHANGED", outlookTo: "NEUTRAL", convictionFrom: "HIGH" });
  });

  it("a stock with a view and no outlook yet gets one at its first review; a seed has none to rate", () => {
    refused({ outlookFrom: null }, "has no outlook yet");
    ok({ outlookFrom: null, outlookTo: "NEUTRAL" });
    ok({ outlookFrom: null, hasView: false });
  });

  it("a new conviction or outlook with no reason refuses the whole note, so one review is one line", () => {
    refused({ verdict: "WEAKER", convictionTo: "LOW", convictionReason: undefined }, "Send conviction_rationale");
    refused({ outlookTo: "NEUTRAL", outlookReason: " " }, "Send your rewritten opinion");
    // The level it already has, sent again, is no change and needs no reason.
    ok({ convictionTo: "MEDIUM", convictionReason: undefined });
    ok({ outlookTo: "BULLISH", outlookReason: undefined });
  });

  it("a broken case always comes with the rewritten opinion; any other look sends one when the analyst's call changed, which is not refused", () => {
    refused({ verdict: "BROKEN", outlookReason: undefined }, "Send your rewritten opinion with BROKEN");
    ok({ verdict: "WEAKER", outlookReason: undefined });
    ok({ verdict: "STRONGER", outlookReason: undefined });
    ok({ verdict: "UNCHANGED", outlookReason: "Neutral at $703: I'd take the sale the floor wrote." });
  });

  it("outlook is a soft value: a broken verdict may leave it as it is, and no sale is asked for", () => {
    ok({ verdict: "BROKEN" });
    ok({ verdict: "BROKEN", convictionTo: "LOW", outlookTo: "BEARISH" });
  });
});
