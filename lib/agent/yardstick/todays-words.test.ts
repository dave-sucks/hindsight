/**
 * todays-words.test.ts — the saved cases reach the model in today's words
 * (gap g-case-recorded-turns): no call to a tool that is gone, no retired
 * rule's words in a reply, no situation the catalog no longer has, in the
 * recorded turns and in the book the first message carries. Read on the
 * committed cases.
 */
import { readFileSync, readdirSync } from "fs";
import type { ModelMessage } from "ai";
import { SITUATIONS } from "@/lib/agent/situations";
import { getThesesDataToday, inTodaysWords, sentFactsToday, tagToday } from "@/lib/agent/yardstick/todays-words";
import { FIX_THESE_FIELDS, PASS_TAKES_NO_LOOK } from "@/lib/agent/thesis-research/decision";

type Part = { type: string; toolName?: string; toolCallId?: string; input?: Record<string, unknown>; output?: { value?: Record<string, unknown> & { data?: Record<string, unknown> } } };
type Case = { mode?: string; messages?: ModelMessage[]; sentFacts?: Record<string, string> };

const CASES = readdirSync("scripts/hero-cases").filter((f) => f.endsWith(".json") && f !== "account-grades.json").map((f) => f.slice(0, -5));
const caseOf = (name: string) => JSON.parse(readFileSync(`scripts/hero-cases/${name}.json`, "utf8")) as Case;
const today = (name: string) => inTodaysWords(caseOf(name).messages ?? [], { chat: caseOf(name).mode === "principal" });
const partsOf = (ms: ModelMessage[]) => ms.flatMap((m) => (Array.isArray(m.content) ? (m.content as Part[]) : []));
const results = (ps: Part[], tool: string) => ps.filter((p) => p.type === "tool-result" && p.toolName === tool);
const calls = (ps: Part[], tool: string) => ps.filter((p) => p.type === "tool-call" && p.toolName === tool);

/** A retired rule's words: the plan check, the score and its minimum, the risk cap, size advice. */
const RETIRED = /R\/R|composite|minimum confidence|invalid_thesis_shape|plan is invalid|\(cap \d|OVER the cap|Regime RISK|full size|half size|breakouts fail/;
const CODE = /^[A-Z][A-Z_]{3,}$/;

describe("a saved case's recorded turns, in today's words", () => {
  it.each(CASES)("%s calls no tool that is gone, and its replies name no retired rule or situation", (name) => {
    const parts = partsOf(today(name));
    expect(parts.filter((p) => p.toolName === "update_thesis")).toEqual([]);
    // Every call is answered, and every answer has its call.
    const ids = (type: string) => parts.filter((p) => p.type === type).map((p) => p.toolCallId).sort();
    expect(ids("tool-result")).toEqual(ids("tool-call"));
    for (const p of results(parts, "get_theses")) {
      for (const k of ["theses", "quiet_theses", "sold_to_review"]) {
        for (const row of (p.output?.value?.data?.[k] as Array<{ situations?: string[] }> | undefined) ?? []) for (const s of row.situations ?? []) expect(Object.keys(SITUATIONS)).toContain(s);
      }
    }
    // What today's tools answered, and the portfolio as today's says it.
    const made = parts.filter((p) => p.type === "tool-result" && /-(triggers|note|status)$/.test(String(p.toolCallId)));
    for (const p of [...made, ...results(parts, "get_portfolio_context")]) expect(JSON.stringify(p.output)).not.toMatch(RETIRED);
    for (const p of results(parts, "get_portfolio_context")) {
      for (const pos of (p.output?.value?.data?.positions as Array<Record<string, unknown>>) ?? []) for (const k of ["targetPrice", "stopLoss", "thesis"]) expect(pos).not.toHaveProperty(k);
    }
  });

  it("CEG's run, as the replay hands it on (its book read moved into the first message): BWXT's and GD's edits that landed, GD's refused change gone, VST a note", () => {
    const recorded = caseOf("ceg-plan-stands").messages ?? [];
    const before = partsOf(recorded);
    // As scripts/hero-case.ts's bookReadOf does: the whole-book read leaves the conversation for the first message.
    const read = before.find((p) => p.type === "tool-call" && p.toolName === "get_theses" && !((p.input?.tickers as unknown[] | undefined)?.length || (p.input?.ids as unknown[] | undefined)?.length))!;
    const moved = recorded.map((m) => (Array.isArray(m.content) ? ({ ...m, content: (m.content as Part[]).filter((p) => p.toolCallId !== read.toolCallId) } as ModelMessage) : m));
    expect(calls(partsOf(inTodaysWords(moved)), "edit_triggers")).toEqual([]);
    const after = partsOf(inTodaysWords(moved, { recorded }));
    const edits = calls(after, "edit_triggers");
    expect(edits.map((c) => c.input!.thesis_id)).toEqual(["cmqb2ksrb000m04l6ifhce815", "cmqb2k3mz000a04l69hca1w1s"]);
    // BWXT: the buy to $148 and the review line to $133, each by its short id with a reason. Its "Sell if below $138" is a
    // watch's stop, which today's tools neither make nor move: that edit is left out.
    const bwxt = edits[0].input!.edit as Array<{ id: string; value?: number; reason: string }>;
    expect(bwxt.map((e) => e.value)).toEqual([148, 133]);
    expect((edits[1].input!.edit as Array<{ value?: number }>).map((e) => e.value)).toEqual([315]);
    // Each landed trigger's reply says it as saved, as edit_triggers' does.
    for (const r of results(after, "edit_triggers")) for (const o of r.output!.value!.data!.trigger_ops as Array<{ saved?: string }>) expect(o.saved).toMatch(/ · when it fires: .+ — /);
    for (const e of bwxt) {
      expect(e.id.length).toBeLessThan(36);
      expect(e.reason.length).toBeGreaterThan(10);
    }
    const said = results(after, "edit_triggers")[0].output!.value!.summary as string;
    expect(said).toMatch(/^Updated BWXT: Buy if above \$162\.91 → Buy if above \$148/);
    expect(said).not.toMatch(/Sell if/);
    // GD's second change was refused, so it did nothing: no call, no reply.
    const gdRefused = before.find((p) => p.type === "tool-call" && p.toolName === "update_thesis" && Array.isArray(p.input?.add_triggers))!;
    expect(after.some((p) => String(p.toolCallId).startsWith(String(gdRefused.toolCallId)))).toBe(false);
    // Each save's words are its note; VST changed nothing else.
    const notes = calls(after, "write_note");
    expect(notes.map((c) => c.input!.thesis_id)).toEqual(["cmqb2ksrb000m04l6ifhce815", "cmqb2k3mz000a04l69hca1w1s", "cmqb2ro9x000004jiado1yk0a"]);
  });

  it("WST's run: a promoted stock back on watch is the note and watch_again", () => {
    const after = partsOf(today("wst-buy-level-arrives"));
    expect(calls(after, "watch_again").map((c) => c.input)).toEqual([{ thesis_id: "cmqb2ku1a000q04l6jtquuqr6" }, { thesis_id: "cmqop1xmy000i04l5ndudgzib" }]);
    expect(calls(after, "write_note")).toHaveLength(2);
  });

  it("EME's chat: the buy is an add, the note gets the chat's reply, and the watch's stop and target are not written", () => {
    const eme = JSON.parse(readFileSync("lib/agent/__fixtures__/eme-chat-2026-09-29.json", "utf8")) as { messages: ModelMessage[] };
    const after = partsOf(inTodaysWords(eme.messages, { chat: true }));
    const add = calls(after, "edit_triggers")[0].input!.add as Array<{ condition: unknown; action: string }>;
    expect(add).toEqual([expect.objectContaining({ action: "ENTER", condition: { watch: "price", is: "above", value: 807.42, settings: { close: true } } })]);
    expect(results(after, "write_note")[0].output!.value!.summary).toBe("Note written on $EME.");
  });

  it("a call to a tool that still exists takes today's arguments only", () => {
    const keysOf = (t: string) =>
      ({
        place_trade: ["ticker", "size", "sell_if_below", "sell_reason", "thesis_id"],
        sell: ["percent"],
        edit_triggers: ["thesis_id", "add", "edit", "remove", "setup_id"],
        dispatch_thesis_research: ["ticker", "brief", "source_link"],
        submit_thesis: ["direction", "rationale", "core_belief", "conviction", "conviction_rationale", "review"],
      } as Record<string, string[]>)[t] ?? null;
    const wst = calls(partsOf(inTodaysWords(caseOf("wst-buy-level-arrives").messages ?? [], { keysOf })), "place_trade")[0].input!;
    expect(wst).toEqual({ ticker: "CEG", size: "full", sell_if_below: 220, sell_reason: expect.stringMatching(/^My stop is \$220, where I.d sell/), thesis_id: "cmqb2ku1a000q04l6jtquuqr6" });
    expect(calls(partsOf(inTodaysWords(caseOf("mu-sale-then-note").messages ?? [], { keysOf })), "sell")[0].input).toEqual({ percent: 100 });
    const mp = calls(partsOf(inTodaysWords(caseOf("mp-buy-line-then-note").messages ?? [], { keysOf })), "edit_triggers")[0].input!;
    expect(mp.add).toEqual([{ condition: { watch: "price", is: "above", settings: { close: true }, value: 39.8 }, action: "ENTER", reason: expect.stringMatching(/^If MP can close/), fire_mode: "ASK_NOW" }]);
    expect(mp.setup_id).toBe("PRE_CATALYST");
    // A run's ask for research: its reason is today's brief.
    for (const c of calls(partsOf(inTodaysWords(caseOf("ceg-plan-stands").messages ?? [], { keysOf })), "dispatch_thesis_research")) expect(c.input).toEqual({ ticker: expect.any(String), brief: expect.stringMatching(/^(EME is stale research|PLTR is flagged)/) });
  });

  it("an old get_theses list call with no detail was the work list's read: today a row; one by name stays full (TOOLS.md §3)", () => {
    const keysOf = (t: string) => (t === "get_theses" ? ["tickers", "ids", "status", "analyst", "since", "limit", "detail"] : null);
    const call = (toolCallId: string, input: object): ModelMessage => ({ role: "assistant", content: [{ type: "tool-call", toolCallId, toolName: "get_theses", input }] } as ModelMessage);
    const today = calls(partsOf(inTodaysWords([call("a", {}), call("b", { tickers: ["MU"] }), call("c", { detail: "book" }), call("d", { tickers: ["MU"], include_history: true })], { keysOf })), "get_theses");
    expect(today.map((c) => c.input)).toEqual([{ detail: "row" }, { tickers: ["MU"] }, { detail: "full" }, { tickers: ["MU"], detail: "full" }]);
  });

  it("PR 3 of TOOLS.md and ER-150: a recorded stock read is get_stocks in full on a list, so is get_earnings_data, the screen is get_stocks, a filings symbol is symbols", () => {
    const keysOf = (t: string) => (({ get_stocks: ["tickers", "detail", "since", "filters", "reports_within_days"], get_sec_filings: ["symbols", "forms", "find"] }) as Record<string, string[]>)[t] ?? null;
    const call = (toolCallId: string, toolName: string, input: object): ModelMessage => ({ role: "assistant", content: [{ type: "tool-call", toolCallId, toolName, input }] } as ModelMessage);
    const parts = partsOf(
      inTodaysWords(
        [
          call("a", "get_stock_data", { ticker: "MU", include_technicals: true }),
          call("b", "get_earnings_data", { ticker: "NVDA" }),
          call("c", "get_sec_filings", { symbol: "VRTX", symbols: ["MRNA"], forms: ["10-Q"] }),
          call("d", "screen_stocks", { filters: [{ column: "move_today", min: 5 }] }),
          call("e", "get_earnings_calendar", { days: 7, scope: "all" }),
          call("f", "get_stocks", { tickers: ["KEYS"], depth: "full" }),
        ],
        { keysOf },
      ),
    );
    expect(calls(parts, "get_stocks").map((c) => c.input)).toEqual([
      { tickers: ["MU"], detail: "full" },
      { tickers: ["NVDA"], detail: "full" },
      { filters: [{ column: "move_today", min: 5 }] },
      { reports_within_days: 7 },
      // ER-189: get_stocks' depth is detail.
      { tickers: ["KEYS"], detail: "full" },
    ]);
    for (const old of ["get_stock_data", "get_earnings_data", "screen_stocks", "get_earnings_calendar"]) expect(calls(parts, old)).toEqual([]);
    expect(calls(parts, "get_sec_filings")[0].input).toEqual({ symbols: ["VRTX", "MRNA"], forms: ["10-Q"] });
    // A recorded one-stock reply is what its run read: the history in its summary, not again in its data.
    const result: ModelMessage = { role: "tool", content: [{ type: "tool-result", toolCallId: "a", toolName: "get_stock_data", output: { type: "json", value: { ok: true, summary: "[Our history with $MU] …", data: { priorCoverage: "…", quote: { price: 1 } } } } }] } as ModelMessage;
    const out = (inTodaysWords([result])[0].content as unknown as Array<{ output: { value: { data: Record<string, unknown> } } }>)[0].output.value.data;
    expect(out).toEqual({ quote: { price: 1 } });
  });

  it("SNDK's Writer: its PASS with two reviews keeps the report's review as its Review on the save, and the save's refusal says it as today's does", () => {
    const keysOf = (t: string) => (t === "submit_thesis" ? ["direction", "rationale", "core_belief", "kpis", "opinion", "conviction", "conviction_rationale", "review_after_next_report", "review_after_event", "review_why"] : null);
    const after = partsOf(inTodaysWords(caseOf("sndk-writer-pass-sent-back").messages ?? [], { keysOf }));
    const sent = calls(after, "submit_thesis")[0].input!;
    expect(sent.direction).toBe("PASS");
    expect(sent).toMatchObject({ review_after_next_report: true, review_why: expect.stringMatching(/^The January earnings print/) });
    expect(sent).not.toHaveProperty("review");
    expect(sent).not.toHaveProperty("triggers");
    // Its assumptions and what would prove it wrong are its KPIs, as the migration copied them.
    const recorded = calls(partsOf(caseOf("sndk-writer-pass-sent-back").messages ?? []), "submit_thesis")[0].input!;
    expect(sent.kpis).toEqual([...(recorded.key_assumptions as string[]), ...(recorded.invalidation_conditions as string[])]);
    expect(results(after, "submit_thesis")[0].output!.value).toMatchObject({ accepted: false, errors: [PASS_TAKES_NO_LOOK], instruction: FIX_THESE_FIELDS });
  });

  it("an old tag is today's: the decision, then the why", () => {
    expect(tagToday("SALE_FIRED", "sale signal: Sell if below $804")).toBe("Possible sell · below $804");
    expect(tagToday("REVIEW_DUE", "review due: Review if below 7% from yesterday's close")).toBe("Review · below 7% from yesterday's close");
    expect(tagToday("SALE_FIRED", "sale signal")).toBe("Possible sell");
    expect(tagToday("SALE_FIRED", "Possible sell · below $236")).toBe("Possible sell · below $236");
  });

  it("keeps a renamed situation by its new code: MU's EARNINGS is today's report", () => {
    const rows = results(partsOf(today("mu-earnings-review")), "get_theses").flatMap((p) => (p.output?.value?.data?.theses as Array<{ ticker: string; situations: string[] }>) ?? []);
    expect(rows.find((r) => r.ticker === "MU")!.situations).toEqual(["REPORT", "ADD_FIRED"]);
  });
});

describe("the book in a saved case's first message, in today's words", () => {
  it.each(CASES.filter((n) => caseOf(n).sentFacts))("%s: the facts it was sent name each situation by its tag, and its guidance by its name", (name) => {
    for (const text of Object.values(sentFactsToday(caseOf(name).sentFacts!))) {
      if (typeof text !== "string") continue;
      for (const line of text.split("\n").filter((l) => /^\s*[{[]/.test(l))) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          continue;
        }
        const walk = (v: unknown): void => {
          if (Array.isArray(v)) return v.forEach(walk);
          if (!v || typeof v !== "object") return;
          for (const [k, x] of Object.entries(v)) {
            if (k === "situations" && Array.isArray(x)) for (const s of x) expect(String(s)).not.toMatch(/^[A-Z][A-Z_]{3,}(:|$)/);
            if (k === "guidance" && x && typeof x === "object") for (const g of Object.keys(x)) expect(g).not.toMatch(CODE);
            walk(x);
          }
        };
        walk(parsed);
      }
    }
  });

  it.each(CASES.filter((n) => caseOf(n).sentFacts))("%s: no situation code is left anywhere in the facts it was sent, in any layout", (name) => {
    const codes = [...Object.keys(SITUATIONS), "PROTECTIVE_SALE", "BUY_ARRIVES", "ADD_OR_WINNER", "EARNINGS", "PLAN_PROBLEM", "NO_SETUP_NAMED", "QUIET_WATCH_WOKE", "STALE_RESEARCH", "YOUR_WORD_UNANSWERED"];
    // Whole words, wherever they stand: in a row, a sentence or a line above it.
    const left = new RegExp(`\\b(${codes.join("|")})\\b`);
    for (const text of Object.values(sentFactsToday(caseOf(name).sentFacts!))) if (typeof text === "string") expect(text).not.toMatch(left);
  });

  it("MU's flush: the stock's row shows the review and the sale as today's tags", () => {
    const stock = sentFactsToday(caseOf("mu-flush-declined-sale").sentFacts!).the_stock;
    expect(stock).toContain('"Review · below 7% from yesterday\'s close"');
    expect(stock).toContain('"Possible sell · below $804"');
  });

  it("KEYS's book: NVDA's possible sell by its tag, the sold stock as just sold, the guidance by name", () => {
    const book = sentFactsToday(caseOf("keys-sold-in-the-fall").sentFacts!).the_book;
    expect(book).toContain('"situations":["Possible sell · below $236"]');
    expect(book).toContain('"situations":["Just sold"]');
    expect(book).not.toMatch(/PROTECTIVE_SALE|SOLD_ONE_REVIEW|REVIEW_DUE/);
    expect(book).toMatch(/"guidance":\{"Possible sell":/);
  });

  it("a recorded book read, rebuilt, has today's codes only", () => {
    for (const name of CASES) {
      for (const p of results(partsOf(caseOf(name).messages ?? []), "get_theses")) {
        const data = getThesesDataToday((p.output?.value?.data ?? {}) as Record<string, unknown>);
        for (const row of (data.theses as Array<{ situations?: string[] }> | undefined) ?? []) for (const s of row.situations ?? []) expect(s in SITUATIONS).toBe(true);
      }
    }
  });
});
