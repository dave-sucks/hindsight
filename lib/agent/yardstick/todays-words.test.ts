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
import { getThesesDataToday, inTodaysWords, sentFactsToday } from "@/lib/agent/yardstick/todays-words";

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

  it("CEG's run: BWXT's changes are trigger edits and a note, GD's refused change is gone, VST is a note", () => {
    const before = partsOf(caseOf("ceg-plan-stands").messages ?? []);
    const after = partsOf(today("ceg-plan-stands"));
    const edits = calls(after, "edit_triggers");
    expect(edits.map((c) => c.input!.thesis_id)).toEqual(["cmqb2ksrb000m04l6ifhce815", "cmqb2k3mz000a04l69hca1w1s"]);
    // BWXT: the buy to $148, the floor and the review line to $133, each by its short id with a reason.
    const bwxt = edits[0].input!.edit as Array<{ id: string; value?: number; reason: string }>;
    expect(bwxt.map((e) => e.value)).toEqual([148, 133, 133]);
    for (const e of bwxt) {
      expect(e.id.length).toBeLessThan(36);
      expect(e.reason.length).toBeGreaterThan(10);
    }
    const said = results(after, "edit_triggers")[0].output!.value!.summary as string;
    expect(said).toMatch(/^Updated BWXT: Buy if above \$162\.91 → Buy if above \$148/);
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
    const after = partsOf(today("eme-reply"));
    const add = calls(after, "edit_triggers")[0].input!.add as Array<{ condition: unknown; action: string }>;
    expect(add).toEqual([expect.objectContaining({ action: "ENTER", condition: { watch: "price", is: "above", value: 807.42, settings: { close: true } } })]);
    expect(results(after, "write_note")[0].output!.value!.summary).toBe("Note written on $EME.");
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
