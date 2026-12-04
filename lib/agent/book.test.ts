jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { casesText } from "./book";

describe("the book, and what each case rests on (expert review 2.5-5)", () => {
  it("lists each stock once, the held one, held then watched, with its analyst, its belief's first sentence and its KPIs; no buy lines", () => {
    const text = casesText([
      { ticker: "ceg", status: "WATCHING", analyst: "PEAD Specialist", belief: "A watch.", kpis: ["a watch's line"] },
      { ticker: "CEG", status: "HOLDING", analyst: "Secular Compounder", belief: "Nuclear power wins the data-center contracts. More.", kpis: ["Nuclear contracts: on track at 500 MW+ a quarter, broken under 300 MW for two quarters. Read at each report [STRUCTURED:filings]", "Guidance: broken by a cut at any report."] },
      { ticker: "AAOI", status: "WATCHING", analyst: null, belief: null, kpis: [] },
    ]);
    expect(text).toBe(
      [
        "## The book, and what each case rests on",
        "Holding (1):",
        "- CEG · Secular Compounder · Nuclear power wins the data-center contracts.",
        "  - Nuclear contracts: on track at 500 MW+ a quarter, broken under 300 MW for two quarters. Read at each report",
        "  - Guidance: broken by a cut at any report.",
        "Watching (1):",
        "- AAOI · no belief written",
      ].join("\n"),
    );
  });

  it("says none when nothing is held or watched", () => {
    expect(casesText([])).toBe("## The book, and what each case rests on\nHolding (0):\n- none\nWatching (0):\n- none");
  });
});
