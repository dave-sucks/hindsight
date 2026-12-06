import { caseAnalyst, withTodaysAnalyst, type TodaysAnalyst } from "./todays-analyst";

const TODAY: TodaysAnalyst[] = [
  { name: "Secular Compounder", analystPrompt: "Today's strategy.", setupIds: ["COMPOUNDER_ACCUMULATION"], tradingEnvironment: "LIVE" },
  { name: "PEAD Specialist", analystPrompt: "The drift, today.", setupIds: ["PEAD", "EPISODIC_PIVOT"], tradingEnvironment: "LIVE" },
];

describe("a saved case's analyst, with today's strategy (gap g-case-analyst-text)", () => {
  it("a morning case: the config's text and playbooks, and the run input's copy of the text; sizes and the rest stay", () => {
    const c = {
      what: "a morning run",
      promptArgs: {
        config: { name: "Secular Compounder", analystPrompt: "The old text. NON-NEGOTIABLE.", tradeSize: 6312, sectors: ["Technology"] },
        runInput: { analyst: { name: "Secular Compounder", mandate: "The old text. NON-NEGOTIABLE.", tradeSize: 6312 }, portfolio: { cash: 1 } },
      },
    };
    const before = JSON.stringify(c);
    const r = withTodaysAnalyst(c, TODAY);
    expect(r.change).toEqual({ analyst: "Secular Compounder", was: 29, is: 17, playbooksWas: null, playbooksAre: ["COMPOUNDER_ACCUMULATION"] });
    expect(r.case.promptArgs.config).toEqual({ name: "Secular Compounder", analystPrompt: "Today's strategy.", tradeSize: 6312, sectors: ["Technology"], setupIds: ["COMPOUNDER_ACCUMULATION"] });
    expect(r.case.promptArgs.runInput).toEqual({ analyst: { name: "Secular Compounder", mandate: "Today's strategy.", tradeSize: 6312 }, portfolio: { cash: 1 } });
    // The case given is not touched.
    expect(JSON.stringify(c)).toBe(before);
  });

  it("a trigger case, a pinned chat and an old Writer case, each where it keeps its analyst", () => {
    const trigger = withTodaysAnalyst({ promptArgs: { analyst: { name: "PEAD Specialist", analystPrompt: "Old.", setupIds: ["PEAD"] }, trigger: { id: "t1" } } }, TODAY);
    expect(trigger.case.promptArgs.analyst).toEqual({ name: "PEAD Specialist", analystPrompt: "The drift, today.", setupIds: ["PEAD", "EPISODIC_PIVOT"] });
    expect(trigger.change).toMatchObject({ playbooksWas: ["PEAD"], playbooksAre: ["PEAD", "EPISODIC_PIVOT"] });

    const older = withTodaysAnalyst({ promptArgs: { analyst: { name: "PEAD Specialist", mandate: "Old." } } }, TODAY);
    expect(older.case.promptArgs.analyst).toEqual({ name: "PEAD Specialist", mandate: "The drift, today.", setupIds: ["PEAD", "EPISODIC_PIVOT"] });

    const chat = withTodaysAnalyst({ promptArgs: { scopedAnalyst: { id: "a1", name: "Secular Compounder", analystPrompt: "Old.", watchlist: [] } } }, TODAY);
    expect(chat.case.promptArgs.scopedAnalyst).toEqual({ id: "a1", name: "Secular Compounder", analystPrompt: "Today's strategy.", watchlist: [], setupIds: ["COMPOUNDER_ACCUMULATION"] });

    const writer = withTodaysAnalyst({ promptArgs: { analystName: "Secular Compounder", analystPrompt: "Old.", setupIds: ["COMPOUNDER_ACCUMULATION", "BASE_BREAKOUT"], ticker: "BWXT" } }, TODAY);
    expect(writer.case.promptArgs).toEqual({ analystName: "Secular Compounder", analystPrompt: "Today's strategy.", setupIds: ["COMPOUNDER_ACCUMULATION"], ticker: "BWXT" });
  });

  it("leaves a case alone when it carries today's, names no analyst, or names one that is gone (and says which)", () => {
    const current = { promptArgs: { analyst: { name: "PEAD Specialist", analystPrompt: "The drift, today.", setupIds: ["PEAD", "EPISODIC_PIVOT"] } } };
    expect(withTodaysAnalyst(current, TODAY)).toEqual({ case: current, change: null, unknown: null });
    const account = { promptArgs: { scopedAnalyst: null, message: "what do we own" } };
    expect(withTodaysAnalyst(account, TODAY)).toEqual({ case: account, change: null, unknown: null });
    const gone = { promptArgs: { config: { name: "Quality Leaders", analystPrompt: "Its text." } } };
    expect(withTodaysAnalyst(gone, TODAY)).toEqual({ case: gone, change: null, unknown: "Quality Leaders" });
    expect(caseAnalyst(gone)).toBe("Quality Leaders");
    expect(caseAnalyst(account)).toBeNull();
  });

  it("takes the case's own book when two analysts share a name", () => {
    const both: TodaysAnalyst[] = [{ name: "Tech Leaders", analystPrompt: "Paper's.", setupIds: [], tradingEnvironment: "PAPER" }, { name: "Tech Leaders", analystPrompt: "Live's.", setupIds: ["BASE_BREAKOUT"], tradingEnvironment: "LIVE" }];
    const c = { promptArgs: { analyst: { name: "Tech Leaders", analystPrompt: "Old.", setupIds: [] } } };
    expect((withTodaysAnalyst(c, both, "LIVE").case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Live's.");
    expect((withTodaysAnalyst(c, both, "PAPER").case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Paper's.");
    expect((withTodaysAnalyst(c, both).case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Paper's.");
  });
});
