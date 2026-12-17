import { applyOpinionEdits, opinionToQuote } from "./opinion-edits";

const OPINION = [
  "Bullish at $184: a confirmed breakout, and the entry is tight.",
  "At 22.4× this year's EPS it trades below CME at 28× [WEB:https://example.com/a], and the Street's average target is $200 [STRUCTURED:analystConsensus].",
  "I’d add on a pullback to the 20-day average.",
].join("\n\n");

describe("the opinion, edited the way Edit edits a file", () => {
  it("an edit replaces the text it quotes, and the rest stays", () => {
    const r = applyOpinionEdits(OPINION, [{ old_text: "Bullish at $184: a confirmed breakout, and the entry is tight.", new_text: "Neutral at $201: the breakout ran to the Street's target." }]);
    expect(r).toEqual({ ok: true, text: OPINION.replace("Bullish at $184: a confirmed breakout, and the entry is tight.", "Neutral at $201: the breakout ran to the Street's target.") });
  });

  it("edits apply in order, each to the text the one before it left", () => {
    const r = applyOpinionEdits(OPINION, [
      { old_text: "the entry is tight", new_text: "the entry is near" },
      { old_text: "entry is near.", new_text: "entry is near the pivot." },
    ]);
    expect(r.ok && r.text.split("\n\n")[0]).toBe("Bullish at $184: a confirmed breakout, and the entry is near the pivot.");
  });

  it("a quote not in the opinion is refused, with the stored opinion to quote from", () => {
    const r = applyOpinionEdits(OPINION, [{ old_text: "Bearish at $150.", new_text: "x" }]);
    expect(r).toEqual({
      ok: false,
      why: "The opinion's edit quotes text that is not in the stored opinion. Each old_text is copied exactly from the opinion and found there once.",
      toQuote: `The stored opinion, to quote from:\n\n${OPINION}`,
    });
  });

  it("a quote found twice is refused: quote more around it", () => {
    const r = applyOpinionEdits(OPINION, [{ old_text: "×", new_text: "x" }]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.why).toBe("The opinion's edit quotes text found 2 times in the stored opinion: quote more of the sentence around it. Each old_text is copied exactly from the opinion and found there once.");
  });

  it("a later edit whose quote an earlier one changed is refused, saying so; the stored opinion is the one to quote", () => {
    const r = applyOpinionEdits(OPINION, [
      { old_text: "the entry is tight", new_text: "the entry is near" },
      { old_text: "the entry is tight", new_text: "x" },
    ]);
    expect(!r.ok && r.why).toBe("Edit 2 of the opinion quotes text that is not in the stored opinion, as the edits before it leave it. Each old_text is copied exactly from the opinion and found there once.");
    expect(!r.ok && r.toQuote).toBe(`The stored opinion, to quote from:\n\n${OPINION}`);
  });

  it("a quote copied from a read matches: the reads show no citation tags, no bold marks, and straight quotes", () => {
    const shown = "At 22.4× this year's EPS it trades below CME at 28×, and the Street's average target is $200.";
    const r = applyOpinionEdits(OPINION, [
      { old_text: shown, new_text: "At 24.5× this year's EPS it trades level with CME." },
      { old_text: "I'd add on a pullback", new_text: "I'd add on a pullback, half size," },
    ]);
    expect(r.ok && r.text.split("\n\n").slice(1)).toEqual(["At 24.5× this year's EPS it trades level with CME.", "I'd add on a pullback, half size, to the 20-day average."]);
  });

  it("a quote of the row's cut paragraph, its \"…\" included, matches the paragraph", () => {
    const r = applyOpinionEdits(OPINION, [{ old_text: "Bullish at $184: a confirmed breakout, and the entry is tight. …", new_text: "Neutral at $201." }]);
    expect(r.ok && r.text.split("\n\n")[0]).toBe("Neutral at $201.");
  });

  it("a stock with no opinion yet takes one edit with an empty old_text; one with an opinion refuses it", () => {
    expect(applyOpinionEdits(null, [{ old_text: "", new_text: "Neutral at $50." }])).toEqual({ ok: true, text: "Neutral at $50." });
    const r = applyOpinionEdits(OPINION, [{ old_text: "", new_text: "Neutral at $50." }]);
    expect(!r.ok && r.why).toBe("The opinion's edit has an empty old_text, and the opinion has text: quote the text it changes.");
  });

  it("with no opinion, the refusal says how to write the first one", () => {
    expect(opinionToQuote("")).toBe("The stock has no opinion yet: send one edit with an empty old_text.");
  });
});
