jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { readFileSync } from "fs";
import { join } from "path";
import { SITUATIONS } from "@/lib/agent/situations";
import { EVENT_SHAPE, MERGED_CODE, THREAD_SHAPE, fireAction, indexOf, measureLabel, outcomeOf, triggerRunCode, type Raw, type RunRow, type UpdateRow } from "./agent-work";
import { buildFacts } from "./facts";
import { funnelOf, sameDayPairs, tally, unanswered } from "./slice";
import { SHOWN_EVENT, shownPayload } from "@/lib/agent/book-card";

const FIXTURE = join(__dirname, "__fixtures__", "morning-thread-2026-11-13.json");

describe("the saved morning thread (one real run, 2026-11-13, rows cut to id, ticker, status and codes)", () => {
  // The path the situation query reads. If the AI SDK or get_theses changes it, this fails.
  const thread = JSON.parse(readFileSync(FIXTURE, "utf8")) as Array<{ role: string; content: Array<Record<string, unknown>> }>;
  const part = thread.flatMap((m) => m.content).find((p) => p.type === THREAD_SHAPE.part && p.toolName === THREAD_SHAPE.tool);
  const data = THREAD_SHAPE.data.reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], part) as Record<string, Array<Record<string, unknown>>>;
  const codesOf = (list: keyof typeof THREAD_SHAPE.lists) => data[THREAD_SHAPE.lists[list]].map((r) => [r.ticker, r[THREAD_SHAPE.codes]]);

  it("keeps each list's codes where the query reads them", () => {
    expect(codesOf("work")).toEqual([
      ["CEG", ["YOUR_WORD_UNANSWERED"]], ["WST", ["STALE_RESEARCH"]], ["GEV", ["PROTECTIVE_SALE"]],
      ["NOW", ["REVIEW_DUE", "STALE_RESEARCH", "PLAN_PROBLEM"]], ["ETN", ["REVIEW_DUE", "PLAN_PROBLEM"]], ["AAPL", ["STALE_RESEARCH"]],
    ]);
    expect(codesOf("quiet")).toEqual([["MU", []], ["PLTR", []], ["FTNT", ["PLAN_PROBLEM"]], ["AVGO", ["PLAN_PROBLEM"]]]);
    expect(codesOf("sold")).toEqual([["MSFT", ["SOLD_ONE_REVIEW"]]]);
    expect(data[THREAD_SHAPE.lists.work].every((r) => typeof r.id === "string")).toBe(true);
    expect(data[THREAD_SHAPE.lists.sold].every((r) => typeof r.thesis_id === "string")).toBe(true);
  });

  it("names only codes the app knows, or one deleted since (three on 2026-11-13, a note to answer on 2026-11-19), and stays small", () => {
    const deleted = new Set(["PLAN_PROBLEM", "STALE_RESEARCH", "NO_SETUP_NAMED", "PINNED_NOTE", "YOUR_WORD_UNANSWERED", "NOTE_TO_ANSWER"]);
    const all = Object.values(data).flat().flatMap((r) => r[THREAD_SHAPE.codes] as string[]);
    expect(all.every((c) => c in SITUATIONS || c in MERGED_CODE || deleted.has(c))).toBe(true);
    // A fired sale was renamed for what fired (2026-12-02); the saved thread keeps its old name.
    expect(all.filter((c) => c in MERGED_CODE)).toEqual(["PROTECTIVE_SALE"]);
    expect(readFileSync(FIXTURE).length).toBeLessThan(20_000);
  });
});

describe("a run's saved read (a morning run since its book came in its first message makes no get_theses call)", () => {
  // The same read, saved as the run's book_shown event: the query reads the codes from there. If the saved read moves them, this fails.
  const thread = JSON.parse(readFileSync(FIXTURE, "utf8")) as Array<{ role: string; content: Array<Record<string, unknown>> }>;
  const part = thread.flatMap((m) => m.content).find((p) => p.type === THREAD_SHAPE.part && p.toolName === THREAD_SHAPE.tool) as { output: { value: unknown } };
  const at = <T,>(path: readonly string[], o: unknown) => path.reduce<unknown>((x, k) => (x as Record<string, unknown>)?.[k], o) as T;
  const fromThread = at<Record<string, Array<Record<string, unknown>>>>(THREAD_SHAPE.data, part);
  const fromEvent = at<Record<string, Array<Record<string, unknown>>>>(EVENT_SHAPE.data, shownPayload(part.output.value));

  it("is the run's book_shown event, with each list's ids, tickers and codes where the thread had them", () => {
    expect(EVENT_SHAPE.type).toBe(SHOWN_EVENT);
    for (const key of Object.values(EVENT_SHAPE.lists)) {
      const rows = (d: Record<string, Array<Record<string, unknown>>>) => d[key].map((r) => [r.id ?? r.thesis_id, r.ticker, r[EVENT_SHAPE.codes]]);
      expect(rows(fromEvent)).toEqual(rows(fromThread));
    }
  });
});

describe("a run's saved read since Dec 14: one list, its stock table's rows", () => {
  // A read's reply as get_theses gives it now (stand-in stocks): the table's rows, the thesis beside each at row.
  const read = {
    ok: true,
    ui: "thesis-card",
    summary: "2 stocks.",
    data: {
      count: 2,
      detail: "row",
      stocks: {
        rows: [
          { id: "t1", ticker: "AAA", status: "held", situations: ["Possible sell · below $90"], situationCodes: ["SALE_FIRED"], thesis: { id: "t1" } },
          { id: "t2", ticker: "BBB", status: "sold", situations: ["Just sold"], situationCodes: ["SOLD_ONE_REVIEW"], thesis: { id: "t2" } },
        ],
      },
    },
  };
  const at = <T,>(path: readonly string[], o: unknown) => path.reduce<unknown>((x, k) => (x as Record<string, unknown>)?.[k], o) as T;

  it("keeps each row's id, ticker and codes where the query reads them, in the event and the thread alike", () => {
    const rows = (d: unknown) => at<Array<Record<string, unknown>>>(EVENT_SHAPE.rows, d).map((r) => [r.id, r.ticker, r[EVENT_SHAPE.rowCodes]]);
    const want = [["t1", "AAA", ["SALE_FIRED"]], ["t2", "BBB", ["SOLD_ONE_REVIEW"]]];
    expect(rows(at(EVENT_SHAPE.data, shownPayload(read)))).toEqual(want);
    expect(rows(at(THREAD_SHAPE.data, { output: { value: read } }))).toEqual(want);
  });

  it("every code a row carries is a situation's", () => {
    for (const r of read.data.stocks.rows) for (const c of r.situationCodes) expect(Object.keys(SITUATIONS)).toContain(c);
  });
});

it("puts every merged code on one situation", () => {
  for (const now of Object.values(MERGED_CODE)) expect(Object.keys(SITUATIONS)).toContain(now);
});

const at = (iso: string) => new Date(iso);
const run = (id: string, over: Partial<RunRow> = {}): RunRow => ({
  id, mode: "MORNING_PLAN", analystId: "a1", status: "COMPLETE", createdAt: at("2026-11-11T13:00:00Z"), completedAt: at("2026-11-11T13:10:00Z"),
  parentRunId: null, thesisId: null, action: null, auto: false, ...over,
});
const upd = (id: string, over: Partial<UpdateRow>): UpdateRow => ({
  id, thesisId: "t1", at: at("2026-11-11T13:05:00Z"), type: "REVIEWED", runId: "m1", tradeId: null, triggerId: null,
  triggerAction: null, condition: null, summary: null, keys: [], realOps: false, ...over,
});
const raw = (over: Partial<Raw>): Raw => ({
  analysts: [{ id: "a1", name: "Compounder" }], levels: { analyst: ["an1"], account: ["ac1"] },
  runs: [run("m1")], reads: [], updates: [], orders: [], theses: [{ id: "t1", ticker: "CEG", status: "HOLDING", analystId: "a1", triggerIds: ["s1"], inheritedIds: [] }],
  refusals: [], ...over,
});
const outcome = (r: Raw) => outcomeOf("m1", "t1", indexOf(r)).outcome;

describe("what a run did with a stock", () => {
  it("is a proposal when an order on the stock was made while the run ran, or its note was stamped with one", () => {
    expect(outcome(raw({ orders: [{ id: "o1", thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-11T13:06:00Z") }] }))).toBe("trade");
    expect(outcome(raw({
      orders: [{ id: "o2", thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-11T15:00:00Z") }],
      updates: [upd("u1", { tradeId: "o2" })],
    }))).toBe("trade");
    expect(outcome(raw({ orders: [{ id: "o3", thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-11T15:00:00Z") }] }))).toBe("nothing");
  });

  it("is refused when the gates refused a trade tool on the stock", () => {
    expect(outcome(raw({ refusals: [{ runId: "m1", thesisId: null, ticker: "ceg" }], updates: [upd("u1", {})] }))).toBe("refused");
  });

  it("counts a Writer it dispatched as a research rewrite for the run", () => {
    expect(outcome(raw({ runs: [run("m1"), run("w1", { mode: "THESIS_WRITER", parentRunId: "m1" })], updates: [upd("u1", { runId: "w1", type: "UPDATED", keys: ["bullCase", "stopLoss"] })] }))).toBe("research");
  });

  it("is a level change for a price, trigger or status change, and a note for a wording edit", () => {
    expect(outcome(raw({ updates: [upd("u1", { type: "UPDATED", keys: ["triggerOps"], realOps: true })] }))).toBe("plan");
    expect(outcome(raw({ updates: [upd("u1", { type: "STATUS_CHANGED", keys: ["status"] })] }))).toBe("plan");
    expect(outcome(raw({ updates: [upd("u1", { type: "UPDATED", keys: ["triggerOps"], realOps: false })] }))).toBe("note");
    expect(outcome(raw({ updates: [upd("u1", { type: "UPDATED", keys: ["convictionRationale"] })] }))).toBe("note");
    expect(outcome(raw({}))).toBe("nothing");
  });
});

describe("reading a fire", () => {
  it("takes the action and the measure from the rule on the line, else from its sentence", () => {
    expect(fireAction({ triggerAction: null, summary: "Sell if below $236" })).toBe("EXIT");
    expect(fireAction({ triggerAction: null, summary: "MU plan set down — it closed below the floor" })).toBe("EXIT");
    expect(fireAction({ triggerAction: null, summary: "Buy if above $409 · only on the close" })).toBe("ENTER");
    expect(measureLabel({ watch: "move", is: "below", value: 6, variable: "peak" }, null)).toBe("Give-back off the high");
    expect(measureLabel({ watch: "price", is: "below", variable: "sma200" }, null)).toBe("Price vs an average");
    expect(measureLabel({ watch: "price", is: "below", value: 236 }, null)).toBe("Price vs a set price");
    expect(measureLabel(null, "Sell if down 12% from the high since we bought")).toBe("Give-back off the high");
  });

  it("gives a trigger run its trigger's action's situation, an Auto trade's write-up too", () => {
    expect(triggerRunCode(run("r", { action: "EXIT", auto: true }))).toBe("SALE_FIRED");
    expect(triggerRunCode(run("r", { action: "TRIM" }))).toBe("SALE_FIRED");
    expect(triggerRunCode(run("r", { action: "ENTER", auto: true }))).toBe("BUY_FIRED");
    expect(triggerRunCode(run("r", { action: "ADD" }))).toBe("ADD_FIRED");
    expect(triggerRunCode(run("r", { action: "REVIEW" }))).toBe("REVIEW_DUE");
  });
});

describe("the page's rows from these rules", () => {
  const fire = (id: string, over: Partial<UpdateRow>) => upd(id, { type: "TRIGGER_FIRED", runId: null, summary: "Review if below $878", triggerAction: "REVIEW", ...over });
  const range = { days: 7 as const, since: at("2026-11-06T00:00:00Z"), now: at("2026-11-13T00:00:00Z") };
  const f = buildFacts(
    raw({
      runs: [
        run("m0", { createdAt: at("2026-11-09T13:00:00Z"), completedAt: at("2026-11-09T13:05:00Z") }), run("m1"),
        run("tr1", { mode: "INTRADAY_TACTICAL", createdAt: at("2026-11-11T15:00:00Z"), completedAt: at("2026-11-11T15:02:00Z"), action: "EXIT", thesisId: "t1" }),
      ],
      updates: [
        fire("f1", { at: at("2026-11-10T14:00:00Z"), triggerId: "an1" }),
        fire("f2", { at: at("2026-11-11T15:00:00Z"), runId: "tr1", triggerId: "s1", triggerAction: "EXIT", summary: "Sell if below $236" }),
        fire("f3", { at: at("2026-11-11T15:00:00Z"), runId: "tr1", triggerId: "ac1", triggerAction: "EXIT", summary: "Sell if down 6% from the high since we bought" }),
        upd("u1", { runId: "m1", type: "REVIEWED" }),
      ],
      orders: [{ id: "o1", thesisId: "t1", symbol: "CEG", intent: "CLOSE", status: "EXPIRED", createdAt: at("2026-11-11T15:01:00Z") }],
      reads: [
        { runId: "m0", list: "read", thesisId: null, ticker: null, codes: [] },
        { runId: "m0", list: "work", thesisId: "t1", ticker: "CEG", codes: ["SALE_FIRED", "REVIEW_DUE"] },
        { runId: "m1", list: "read", thesisId: null, ticker: null, codes: [] },
        { runId: "m1", list: "quiet", thesisId: "t9", ticker: "GD", codes: ["PLAN_PROBLEM"] },
      ],
    }),
    range,
  );
  const proposal = new Map(f.proposals.map((p) => [p.id, p]));

  it("answers a fire flagged for review with the next morning run, and a sent one with its trigger run", () => {
    expect(f.fires.map((x) => [x.onFire, x.action, x.outcome])).toEqual([
      ["Flag for Review", "Review", "note"], ["Send to Agent", "Sell", "trade"], ["Send to Agent", "Sell", "trade"],
    ]);
    // Two sale rules fired into one run: two fires, one proposal.
    expect(funnelOf(f.fires.filter((x) => x.action === "Sell"), proposal)).toMatchObject({ fires: 2, looked: 2, proposals: 1, expired: 1 });
    expect(tally(f.fires, (x) => x.level)).toEqual({ Stock: 1, Analyst: 1, Account: 1 });
    expect(sameDayPairs(f.fires)[0]).toMatchObject({ a: "Account: Sell, give-back off the high", b: "Stock: Sell, price vs a set price", stockDays: 1 });
  });

  it("makes a review of each stock on a morning run's work list, with what the run did, and none of a quiet row", () => {
    const listed = f.looks.filter((l) => l.by === "Morning run");
    expect(listed.map((l) => [l.ticker, l.kind, l.situations, l.outcome])).toEqual([["CEG", "Sell", ["possible sell", "review"], "nothing"]]);
    expect(unanswered(f.looks).map((x) => x.ticker)).toEqual(["CEG"]);
    expect(f.looks.filter((l) => l.by === "Trigger run").map((l) => [l.ticker, l.situations, l.outcome])).toEqual([["CEG", ["possible sell"], "trade"]]);
    expect(f.reads).toEqual({ morningRuns: 2, read: 2 });
  });

  it("counts a code saved before the merge as the situation it is now, once per row, and drops one deleted since", () => {
    const merged = buildFacts(raw({ reads: [{ runId: "m1", list: "work", thesisId: "t1", ticker: "CEG", codes: ["YOUR_WORD_UNANSWERED", "PINNED_NOTE", "EARNINGS", "REPORT"] }] }), range);
    expect(merged.looks.map((l) => l.situations)).toEqual([[SITUATIONS.REPORT.name]]);
  });

  it("gives every way a proposal can stand or end its own name", () => {
    const order = (id: string, status: string) => ({ id, thesisId: "t1", symbol: "CEG", intent: "CLOSE", status, createdAt: at("2026-11-11T15:01:00Z") });
    // Since a trigger's proposal can be withdrawn by the close pass, Withdrawn is one more end.
    const ended = buildFacts(raw({ orders: ["EXPIRED", "FILLED", "REJECTED", "WITHDRAWN", "WITHDRAWN", "AWAITING_APPROVAL"].map((st, i) => order(`o${i}`, st)) }), range);
    expect(tally(ended.proposals, (p) => p.end)).toEqual({ Expired: 1, Filled: 1, Declined: 1, Withdrawn: 2, Waiting: 1 });
  });
});
