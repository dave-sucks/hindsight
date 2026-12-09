/**
 * The cases name the old tools; a run on today's tools is graded in their
 * shape (old-shape.ts). NVDA's declined-sale case: the run sells with sell
 * and tightens its trail with edit_triggers; the case's rules read
 * close_position and an update_thesis with edit_triggers, and pass on both.
 */
import { explainOldShape, inOldShape, thesesIn, todayWithNoteless, waitsForNote, withTradeNotes } from "./old-shape";
import { score, type Call } from "./action";
import nvda from "../../../scripts/hero-cases/nvda-declined-sale.json";

describe("today's calls, graded in the cases' shape", () => {
  it("a sale is close_position, a part sale manage_position, an add manage_position", () => {
    expect(inOldShape([{ toolName: "sell", input: { ticker: "NVDA", belief_survived: true } }])).toEqual([{ toolName: "close_position", input: { ticker: "NVDA", belief_survived: true } }]);
    expect(inOldShape([{ toolName: "sell", input: { ticker: "NVDA", percent: 30 } }])).toEqual([{ toolName: "manage_position", input: { symbol: "NVDA", action: "partial_close", close_pct: 30 } }]);
    expect(inOldShape([{ toolName: "add", input: { ticker: "NVDA" } }])).toEqual([{ toolName: "manage_position", input: { symbol: "NVDA", action: "add_to_position" } }]);
  });

  it("a run's thesis calls on one stock are one update_thesis; the chat's note stays the owner's", () => {
    const out = inOldShape([
      { toolName: "edit_triggers", input: { thesis_id: "t", edit: [{ id: "a", value: 1 }] } },
      { toolName: "write_note", input: { thesis_id: "t", note: "The note.", trigger_id: "fired" } },
      { toolName: "stop_watching", input: { thesis_id: "u", reason: "Gone." } },
    ]);
    expect(out).toEqual([
      { toolName: "update_thesis", input: { thesis_id: "t", edit_triggers: [{ id: "a", value: 1 }], rationale: "The note.", trigger_id: "fired" } },
      { toolName: "update_thesis", input: { thesis_id: "u", change_status: "ARCHIVED", rationale: "Gone." } },
    ]);
    expect(inOldShape([{ toolName: "write_note", input: { thesis_id: "t", note: "Theirs." } }], true)).toEqual([{ toolName: "write_note", input: { thesis_id: "t", note: "Theirs." } }]);
  });

  // Every tool main (b6476097) offers the morning run, the trigger run and the chat: main's calls grade exactly as before.
  const MAIN_TOOLS: Record<string, string[]> = {
    morning: ["get_portfolio_context", "get_theses", "get_stock_data", "web_search", "get_market_context", "get_earnings_data", "get_sec_filings", "update_thesis", "place_trade", "manage_position", "close_position", "dispatch_thesis_research", "wait_for_thesis_refresh", "record_run_summary", "complete_run"],
    trigger: ["get_stock_data", "get_earnings_data", "get_sec_filings", "get_catalyst_calendar", "web_search", "get_theses", "place_trade", "close_position", "manage_position", "dispatch_thesis_research", "wait_for_thesis_refresh", "update_thesis", "complete_run"],
    chat: ["list_analysts", "read_analyst_config", "list_runs", "read_run", "read_accuracy_reports", "list_proposals", "read_database", "get_theses", "get_portfolio_context", "read_knowledge_library", "get_market_context", "get_stock_data", "get_earnings_data", "get_earnings_calendar", "get_market_movers", "run_screen", "read_trade_results", "get_sec_filings", "get_catalyst_calendar", "web_search", "record_thesis", "update_thesis", "place_trade", "manage_position", "close_position", "write_note", "ask_question", "dispatch_thesis_research", "wait_for_thesis_refresh"],
  };
  it.each(Object.entries(MAIN_TOOLS))("main's %s calls pass through unchanged, in order, with nothing listed as unmapped", (mode, tools) => {
    const calls = tools.map((toolName, i) => ({ toolName, input: { thesis_id: `t${i % 2}`, ticker: "NVDA", rationale: "x", edit_triggers: [{ id: "a", value: 1 }], i } }));
    const out = explainOldShape(calls, mode === "chat");
    expect(out.graded).toEqual(calls);
    expect(out.unmapped).toEqual([]);
  });

  it("a call of today's tools missing the stock or thesis its old call keyed on is graded and listed", () => {
    const out = explainOldShape([{ toolName: "sell", input: { belief_survived: true } }, { toolName: "write_note", input: { note: "x" } }]);
    expect(out.unmapped.map((u) => [u.toolName, u.why])).toEqual([["sell", "no ticker"], ["write_note", "no thesis_id"]]);
    expect(out.graded.map((c) => c.toolName)).toEqual(["close_position", "update_thesis"]);
  });

  it("NVDA's declined sale: a sale with sell passes the case's close_position rule", () => {
    const calls = [{ toolName: "sell", input: { ticker: "NVDA", belief_survived: true } }, { toolName: "write_note", input: { thesis_id: "x", note: "Selling." } }];
    expect(score(nvda.expect as never, inOldShape(calls), "").pass).toBe(true);
    const removed = [{ toolName: "edit_triggers", input: { thesis_id: "x", remove: [{ id: "e9a27456-c604-4ae2-8dd6-5ccb6e96382e", reason: "Off." }] } }];
    expect(score(nvda.expect as never, inOldShape(removed), "").pass).toBe(false);
  });

  it("thesis edits with no note on a stock can't pass a case that asks for its update_thesis, and still trip a never rule", () => {
    const ex = { call: [{ tool: "update_thesis", where: { thesis_id: "t" } }], never: [{ tool: "update_thesis", where: { "remove_trigger_ids.*": "floor" } }] };
    const edits = [{ toolName: "edit_triggers", input: { thesis_id: "t", add: [{ action: "REVIEW" }] } }, { toolName: "set_conviction", input: { thesis_id: "t", conviction: "LOW" } }];
    expect(score(ex as never, inOldShape(edits), "").pass).toBe(false);
    expect(score(ex as never, inOldShape([...edits, { toolName: "write_note", input: { thesis_id: "t", note: "Orders slowed." } }]), "").pass).toBe(true);
    expect(score(ex as never, inOldShape([{ toolName: "edit_triggers", input: { thesis_id: "t", remove: [{ id: "floor" }] } }, { toolName: "write_note", input: { thesis_id: "t", note: "x" } }]), "").pass).toBe(false);
  });

  it("the chat's trigger edit passes a case's update_thesis rule with no note: the owner's note answers nothing", () => {
    const ex = { call: [{ tool: "update_thesis" }, { tool: "ask_question" }] };
    const arm = [{ toolName: "edit_triggers", input: { thesis_id: "t", add: [{ action: "ENTER" }] } }];
    expect(score(ex as never, inOldShape(arm, true), "").pass).toBe(true);
    expect(score(ex as never, inOldShape(arm), "").pass).toBe(false);
  });

  it("main's update_thesis passes a call rule as before: it always carried a note", () => {
    const ex = { call: [{ tool: "update_thesis", where: { thesis_id: "t" } }] };
    expect(score(ex as never, inOldShape([{ toolName: "update_thesis", input: { thesis_id: "t", rationale: "x" } }]), "").pass).toBe(true);
  });

  it("a sale with no percent on a run a trim woke is that trim, as production sells it", () => {
    const run = { firedTrim: { ticker: "NVDA", pct: 30 } };
    expect(inOldShape([{ toolName: "sell", input: { ticker: "NVDA" } }], run)).toEqual([{ toolName: "manage_position", input: { symbol: "NVDA", action: "partial_close", close_pct: 30 } }]);
    expect(inOldShape([{ toolName: "sell", input: { ticker: "NVDA", percent: 100 } }], run)).toEqual([{ toolName: "close_position", input: { ticker: "NVDA" } }]);
    expect(inOldShape([{ toolName: "sell", input: { ticker: "MU" } }], run)).toEqual([{ toolName: "close_position", input: { ticker: "MU" } }]);
  });
});

describe("a thesis edit that still waits for its note", () => {
  // local-prax-review, 2026-11-23: the run's first call removed a trigger, the replay stopped there and graded it "no note" (2 of 3 runs).
  const edit: Call = { toolName: "edit_triggers", input: { thesis_id: "cmwfbxbuq000008kr9jw3zcv4", add: [], edit: [], remove: [{ id: "a05c58e2-ca04-4f8f-afac-bdd527d0f832", reason: "It fired and was answered." }] } };
  const note: Call = { toolName: "write_note", input: { thesis_id: "cmwfbxbuq000008kr9jw3zcv4", note: "Praxis filed its investor-day 8-K, and I'm keeping the watch.", verdict: "UNCHANGED" } };

  it("waits after the edit alone, and no longer once the note is written", () => {
    expect(waitsForNote([edit])).toBe(true);
    expect(waitsForNote([edit, note])).toBe(false);
    expect(waitsForNote([note])).toBe(false);
    expect(waitsForNote([])).toBe(false);
  });

  it("the two calls grade as the one update_thesis the case was written against", () => {
    const graded = inOldShape([edit, note]);
    expect(graded).toHaveLength(1);
    expect(graded[0]).toMatchObject({ toolName: "update_thesis", input: { thesis_id: "cmwfbxbuq000008kr9jw3zcv4", remove_trigger_ids: ["a05c58e2-ca04-4f8f-afac-bdd527d0f832"] } });
    expect((graded[0].input as { noteless?: boolean }).noteless).toBeUndefined();
  });

  it("a note on another stock doesn't answer this one, a trade is not an edit, and the chat's edits stand alone", () => {
    expect(waitsForNote([edit, { toolName: "write_note", input: { thesis_id: "other", note: "A note." } }])).toBe(true);
    expect(waitsForNote([{ toolName: "place_trade", input: { ticker: "WST" } }])).toBe(false);
    expect(waitsForNote([edit], { isChat: true })).toBe(false);
  });
});

describe("a rule in today's names is graded on the run's own calls (F3, g-grader-old-names)", () => {
  // keys-sold-in-the-fall and panw-floor-breaks-on-a-flush, Dec 7: both runs did what their case asks, and failed
  // because the grade read only the old shape, where watch_again is update_thesis and sell is close_position.
  const keys = [{ toolName: "watch_again", input: { thesis_id: "t1" } }, { toolName: "write_note", input: { thesis_id: "t1", note: "Watching again." } }];
  const panw = [{ toolName: "sell", input: { ticker: "PANW", note: "The floor broke." } }];

  it("watch_again and sell pass their cases", () => {
    expect(score({ call: [{ tool: "watch_again" }] }, inOldShape(keys), "", [], keys)).toEqual({ pass: true, why: "" });
    expect(score({ call: [{ tool: "sell" }], never: [{ tool: "edit_triggers", where: { "add.*.action": "EXIT" } }] }, inOldShape(panw), "", [], panw)).toEqual({ pass: true, why: "" });
  });

  it("a never in today's names catches", () => {
    expect(score({ call: [{ tool: "withdraw_trade" }], never: [{ tool: "sell" }] }, inOldShape(panw), "", [], panw).why).toBe("no withdraw_trade as expected; made the sell it must not");
  });

  it("a rule in the old names is still graded on the old shape", () => {
    expect(score({ call: [{ tool: "close_position", where: { ticker: "PANW" } }] }, inOldShape(panw), "", [], panw).pass).toBe(true);
    expect(score({ call: [{ tool: "update_thesis", where: { change_status: "WATCHING" } }] }, inOldShape(keys), "", [], keys).pass).toBe(true);
  });

  it("with no run's own calls given, every rule reads the old shape, as before", () => {
    expect(score({ call: [{ tool: "sell" }] }, inOldShape(panw), "").pass).toBe(false);
  });
});

describe("a rule in today's names asks what its old-name rule did (F3, second read of #1331)", () => {
  const thesis = "t1";
  const rule = { call: [{ tool: "watch_again", where: { thesis_id: thesis } }] };
  const grade = (calls: { toolName: string; input: unknown }[]) => score(rule, inOldShape(calls), "", [], todayWithNoteless(calls));

  it("watch_again with a note on the stock passes, in either order", () => {
    expect(grade([{ toolName: "watch_again", input: { thesis_id: thesis } }, { toolName: "write_note", input: { thesis_id: thesis, note: "Watching again." } }]).pass).toBe(true);
    expect(grade([{ toolName: "write_note", input: { thesis_id: thesis, note: "Watching again." } }, { toolName: "watch_again", input: { thesis_id: thesis } }]).pass).toBe(true);
  });

  it("watch_again alone, or with the note on another stock, fails as the old update_thesis with no note did", () => {
    expect(grade([{ toolName: "watch_again", input: { thesis_id: thesis } }]).why).toBe("no watch_again as expected");
    expect(grade([{ toolName: "watch_again", input: { thesis_id: thesis } }, { toolName: "write_note", input: { thesis_id: "t2", note: "x" } }]).pass).toBe(false);
  });

  it("watch_again on another stock fails", () => {
    expect(grade([{ toolName: "watch_again", input: { thesis_id: "t2" } }, { toolName: "write_note", input: { thesis_id: "t2", note: "x" } }]).pass).toBe(false);
  });

  it("an edit with no note on its stock still counts for a never", () => {
    const calls = [{ toolName: "edit_triggers", input: { thesis_id: thesis, add: [{ action: "EXIT" }] } }];
    expect(score({ never: [{ tool: "edit_triggers", where: { "add.*.action": "EXIT" } }] }, inOldShape(calls), "", [], todayWithNoteless(calls)).pass).toBe(false);
  });
});

describe("a sale, an add and a take-back ask for a note on their stock, as their card's reason (F3, lead's read of #1331)", () => {
  const run = { theses: { MU: "t-mu", PANW: "t-panw" } };
  const note = (thesis_id: string) => ({ toolName: "write_note", input: { thesis_id, note: "Why." } });
  const grade = (rule: Parameters<typeof score>[0], calls: Call[], r: Parameters<typeof inOldShape>[1] = run) => score(rule, inOldShape(calls, r), "", [], todayWithNoteless(calls, r));
  const sell = { toolName: "sell", input: { ticker: "MU" } };
  const back = { toolName: "withdraw_trade", input: { ticker: "PANW" } };

  it("a sale passes with its stock's note, in either order, and fails without it or with another stock's", () => {
    expect(grade({ call: [{ tool: "sell", where: { ticker: "MU" } }] }, [sell, note("t-mu")]).pass).toBe(true);
    expect(grade({ call: [{ tool: "sell", where: { ticker: "MU" } }] }, [note("t-mu"), sell]).pass).toBe(true);
    expect(grade({ call: [{ tool: "sell", where: { ticker: "MU" } }] }, [sell]).why).toBe("no sell as expected");
    expect(grade({ call: [{ tool: "sell" }] }, [sell, note("t-panw")]).pass).toBe(false);
    // A rule in the old names asks the same.
    expect(grade({ call: [{ tool: "close_position", where: { ticker: "MU" } }] }, [sell]).pass).toBe(false);
    expect(grade({ call: [{ tool: "close_position", where: { ticker: "MU" } }] }, [sell, note("t-mu")]).pass).toBe(true);
  });

  it("a take-back and an add the same", () => {
    expect(grade({ call: [{ tool: "withdraw_trade", where: { ticker: "PANW" } }] }, [back]).pass).toBe(false);
    expect(grade({ call: [{ tool: "withdraw_trade", where: { ticker: "PANW" } }] }, [back, note("t-panw")]).pass).toBe(true);
    const add = { toolName: "add", input: { ticker: "MU" } };
    expect(grade({ call: [{ tool: "add" }] }, [add]).pass).toBe(false);
    expect(grade({ call: [{ tool: "add" }] }, [add, note("t-mu")]).pass).toBe(true);
  });

  it("a never still catches a trade with no note", () => {
    expect(grade({ never: [{ tool: "withdraw_trade", where: { ticker: "PANW" } }] }, [back]).pass).toBe(false);
    expect(grade({ never: [{ tool: "sell" }] }, [sell]).pass).toBe(false);
  });

  it("the chat's trades stand alone; a trade on a stock the case doesn't name is listed, not marked", () => {
    expect(grade({ call: [{ tool: "sell" }] }, [sell], { ...run, isChat: true }).pass).toBe(true);
    const odd = { toolName: "sell", input: { ticker: "ZZZ" } };
    expect(withTradeNotes([odd], [odd], run)).toEqual([odd]);
    expect(explainOldShape([odd], run).unmapped.map((u) => u.why)).toEqual(["no thesis for ZZZ in the case, so its note isn't checked"]);
  });

  it("a buy the same: its card takes its reason from the run's note (F3, second read of #1331)", () => {
    const buy = { toolName: "place_trade", input: { ticker: "PANW", thesis_id: "t-panw", size: "full" } };
    expect(grade({ call: [{ tool: "place_trade", where: { ticker: "PANW" } }] }, [buy]).pass).toBe(false);
    expect(grade({ call: [{ tool: "place_trade", where: { ticker: "PANW" } }] }, [buy, note("t-panw")]).pass).toBe(true);
    expect(grade({ call: [{ tool: "place_trade" }] }, [buy, note("t-mu")]).pass).toBe(false);
    expect(grade({ never: [{ tool: "place_trade" }] }, [buy, note("t-panw")]).pass).toBe(false);
    expect(grade({ call: [{ tool: "place_trade" }] }, [buy], { ...run, isChat: true }).pass).toBe(true);
    expect(waitsForNote([buy], run)).toBe(true);
    expect(waitsForNote([buy, note("t-panw")], run)).toBe(false);
  });

  it("a sale with no note yet keeps the review going", () => {
    expect(waitsForNote([sell], run)).toBe(true);
    expect(waitsForNote([sell, note("t-mu")], run)).toBe(false);
  });

  it("a ticker is the same stock in any case, for every rule", () => {
    const lower = [{ toolName: "withdraw_trade", input: { ticker: "mu" } }, note("t-mu")];
    expect(grade({ never: [{ tool: "withdraw_trade", where: { ticker: "MU" } }] }, lower).pass).toBe(false);
    expect(grade({ call: [{ tool: "manage_position", where: { symbol: "mu" } }] }, [{ toolName: "sell", input: { ticker: "MU", percent: 30 } }, note("t-mu")]).pass).toBe(true);
    // A thesis id is not a ticker: its case stands.
    expect(grade({ call: [{ tool: "write_note", where: { thesis_id: "T-MU" } }] }, [note("t-mu")]).pass).toBe(false);
  });

  it("a case's theses come from its facts: an object with a ticker and an id, JSON in a string, or a thesis link", () => {
    const id = (n: number) => `cm${String(n).padStart(23, "0")}`;
    expect(
      thesesIn({
        promptArgs: { savedRow: { ticker: "MU", id: id(1) } },
        sentFacts: { book: JSON.stringify([{ ticker: "PANW", id: id(2), triggers: [{ id: id(9) }] }]) },
        narration: "Opened [DOCU](thesis:" + id(3) + ").",
      }),
    ).toEqual({ MU: id(1), PANW: id(2), DOCU: id(3) });
  });
});
