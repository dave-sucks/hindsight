import { caseAnalyst, caseAnalystId, withTodaysAnalyst, type TodaysAnalyst } from "./todays-analyst";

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
    expect(withTodaysAnalyst(current, TODAY)).toEqual({ case: current, change: null, unknown: null, severalAccounts: null });
    const account = { promptArgs: { scopedAnalyst: null, message: "what do we own" } };
    expect(withTodaysAnalyst(account, TODAY)).toEqual({ case: account, change: null, unknown: null, severalAccounts: null });
    const gone = { promptArgs: { config: { name: "Quality Leaders", analystPrompt: "Its text." } } };
    expect(withTodaysAnalyst(gone, TODAY)).toEqual({ case: gone, change: null, unknown: "Quality Leaders", severalAccounts: null });
    expect(caseAnalyst(gone)).toBe("Quality Leaders");
    expect(caseAnalyst(account)).toBeNull();
  });

  it("takes the case's own book when two analysts share a name", () => {
    const both: TodaysAnalyst[] = [{ name: "Tech Leaders", analystPrompt: "Paper's.", setupIds: [], tradingEnvironment: "PAPER" }, { name: "Tech Leaders", analystPrompt: "Live's.", setupIds: ["BASE_BREAKOUT"], tradingEnvironment: "LIVE" }];
    const c = { promptArgs: { analyst: { name: "Tech Leaders", analystPrompt: "Old.", setupIds: [] } } };
    expect((withTodaysAnalyst(c, both, { environment: "LIVE" }).case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Live's.");
    expect((withTodaysAnalyst(c, both, { environment: "PAPER" }).case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Paper's.");
    expect((withTodaysAnalyst(c, both).case.promptArgs.analyst as { analystPrompt: string }).analystPrompt).toBe("Paper's.");
  });

  it("matches the name inside the case's account: another account's analyst of the same name is never taken", () => {
    const two: TodaysAnalyst[] = [
      { name: "Secular Compounder", analystPrompt: "Someone else's.", setupIds: ["PEAD"], accountId: "theirs", tradingEnvironment: "LIVE" },
      { name: "Secular Compounder", analystPrompt: "Ours, paper.", setupIds: [], accountId: "ours", tradingEnvironment: "PAPER" },
      { name: "Secular Compounder", analystPrompt: "Ours, live.", setupIds: ["COMPOUNDER_ACCUMULATION"], accountId: "ours", tradingEnvironment: "LIVE" },
      { name: "Tech Leaders", analystPrompt: "Theirs only.", setupIds: [], accountId: "theirs", tradingEnvironment: "LIVE" },
    ];
    const c = { promptArgs: { analyst: { name: "Secular Compounder", analystPrompt: "Old.", setupIds: [] } } };
    const text = (r: { case: typeof c }) => r.case.promptArgs.analyst.analystPrompt;
    // The account first, then that account's book.
    expect(text(withTodaysAnalyst(c, two, { accountId: "ours", environment: "LIVE" }))).toBe("Ours, live.");
    expect(text(withTodaysAnalyst(c, two, { accountId: "ours" }))).toBe("Ours, paper.");
    expect(text(withTodaysAnalyst(c, two, { accountId: "theirs", environment: "LIVE" }))).toBe("Someone else's.");
    // The case's account has no analyst of that name today: left as it was and named, though another account has one.
    const theirs = { promptArgs: { analyst: { name: "Tech Leaders", analystPrompt: "Old.", setupIds: [] } } };
    expect(withTodaysAnalyst(theirs, two, { accountId: "ours", environment: "LIVE" })).toEqual({ case: theirs, change: null, unknown: "Tech Leaders", severalAccounts: null });
    // A case that can't say its account: the name's one account, and no guess between two.
    expect(text(withTodaysAnalyst(theirs, two) as never)).toBe("Theirs only.");
    expect(withTodaysAnalyst(c, two, { environment: "LIVE" })).toEqual({ case: c, change: null, unknown: null, severalAccounts: "Secular Compounder" });
  });

  it("reads the id a pinned chat saved for its analyst, and none where the case saved none", () => {
    expect(caseAnalystId({ promptArgs: { scopedAnalyst: { id: "a1", name: "Secular Compounder", analystPrompt: "Old." } } })).toBe("a1");
    expect(caseAnalystId({ promptArgs: { analyst: { name: "Secular Compounder", analystPrompt: "Old." } } })).toBeNull();
    expect(caseAnalystId({ promptArgs: { message: "what do we own" } })).toBeNull();
  });
});
