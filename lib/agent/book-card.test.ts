/**
 * The morning run's book is text in its first message (lib/agent/context/
 * the-book.ts): its stocks as lines, then its stocks in a situation as
 * blocks. The run page draws the table read at its top: the same lines the
 * model was sent. The read is saved on the run as one event and sent to a
 * live page as a data part: no tool call in the thread (expert review 5.3-7).
 *
 * Through the real get_stocks result and model-output hook, the real save,
 * the real replay converter and the SDK's own UI-stream reader.
 */
import { THESIS_STATUSES } from "@/lib/thesis-status";
import { readUIMessageStream, type ToolSet, type UIMessage, type UIMessageChunk } from "ai";
import { replayTool, thesisRow } from "@/lib/replay";
// The book's second read: its stocks in a situation, at a row's depth; the first is every stock as a line.
import { BOOK_READ } from "./context/the-book";
import { normalizeToolResult } from "@/lib/agent/tool-result";
import { convertPersistedToUIMessages } from "@/lib/agent/convert-messages";
import { historyForModel } from "@/lib/agent/prompt-cache";
import { BOOK_CALL_ID, SHOWN_EVENT, shownPayload, withShownFirst, withoutBookCard } from "./book-card";
import type { ContextRun } from "./context/fact";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

const NOW = new Date("2026-11-18T13:00:00Z");
const ceg = () =>
  thesisRow({
    id: "t_ceg",
    ticker: "CEG",
    status: "WATCHING",
    direction: "LONG",
    horizon: "COMPOUNDER",
    triggers: [{ id: "t_buy", action: "ENTER", predicate: { watch: "price", is: "above", value: 250 }, rationale: "Buy the reclaim." }],
  });

/** The book's first read: every stock a line of the table. */
const LINES_READ = { detail: "line" } as const;

/**
 * The real get_stocks (its description, schema and model-output hook), its execute the recorded read, counted. With
 * `lines`, a read at a line's depth gets that one: the book reads its table, then its stocks in a situation.
 */
async function getStocksOver(result: unknown, lines?: unknown) {
  let mod: typeof import("@/lib/agent/tools/get-stocks") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    mod = await import("@/lib/agent/tools/get-stocks");
  });
  const real = mod!.getStocks({ runId: "r", userId: "u", analystId: "a", runMode: "MORNING_PLAN" } as never) as object;
  const asked: unknown[] = [];
  const answer = (input: unknown) => (lines !== undefined && (input as { detail?: string } | null)?.detail === "line" ? lines : result);
  return { asked, tool: { ...real, execute: async (input: unknown) => (asked.push(input), answer(input)) } };
}

const runWith = (get_stocks: unknown): ContextRun => ({
  subject: { kind: "analyst", userId: "u", accountId: "acct", environment: "PAPER", analystId: "a" },
  now: NOW,
  toolset: { get_stocks } as unknown as ToolSet,
});

/** The real save, with the database stood in for. */
async function saved(opening: unknown[]): Promise<unknown[]> {
  const created: Array<{ content: string }> = [];
  let mod: typeof import("@/lib/agent/run-thread") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({
      prisma: {
        runMessage: { deleteMany: async () => ({ count: 0 }), create: async ({ data }: { data: { content: string } }) => (created.push(data), data) },
        $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
      },
    }));
    mod = await import("@/lib/agent/run-thread");
  });
  await mod!.saveRunThread("run_morning", { opening, messages: [{ role: "assistant", content: [{ type: "text", text: "Two stocks on the list." }] }], steps: [] }, "test");
  return JSON.parse(created[0].content) as unknown[];
}

const kickoff = { role: "user", content: [{ type: "text", text: "It's the start of the trading day." }] };

/** The real saveShown and shownOn, with the run's events stood in for. */
async function events() {
  const rows: Array<{ runId: string; type: string; payload: unknown; createdAt: number }> = [];
  let mod: typeof import("./book-card") | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({
      prisma: {
        runEvent: {
          create: async ({ data }: { data: { runId: string; type: string; payload: unknown } }) => (rows.push({ ...data, createdAt: rows.length }), data),
          findFirst: async ({ where }: { where: { runId: string; type: string } }) => rows.filter((r) => r.runId === where.runId && r.type === where.type).at(-1) ?? null,
        },
      },
    }));
    mod = await import("./book-card");
  });
  return { rows, ...mod! };
}

describe("one read, two versions", () => {
  it("the first message gets the table and the stocks in a situation under the time it was read; the run's event holds the table's read", async () => {
    const { result: lines } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: LINES_READ, quotes: { CEG: 260 } });
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: BOOK_READ, quotes: { CEG: 260 } });
    const { asked, tool } = await getStocksOver(result, lines);
    const run = runWith(tool);
    const { theBook, bookOnScreen } = await import("./context/the-book");

    const text = (await theBook.analyst!(run as never))!;
    expect(text).toContain("## Your book, as of 8:00 AM ET");
    expect(text).not.toContain("get_stocks)");
    expect(text).toContain("CEG");
    // CEG's buy is live: it is in a situation, so the second read comes under its own heading, its block in it.
    expect(text).toContain("## Your stocks in a situation");
    expect(text.split("## Your stocks in a situation")[1]).toContain("### CEG");
    expect(text).not.toContain('"cards"');

    const onScreen = await bookOnScreen(run);
    expect(onScreen).toBe(lines);
    expect(asked).toEqual([{ ...LINES_READ, analyst: "a" }, { ...BOOK_READ, analyst: "a" }]);
  });

  it("the table on the page is the text the model was sent, stock for stock: the table's read feeds both", async () => {
    const rows = [
      ceg(),
      thesisRow({ id: "t_mu", ticker: "MU", status: "HOLDING", direction: "LONG" }),
      thesisRow({ id: "t_now", ticker: "NOW", status: "WATCHING", direction: "LONG" }),
    ];
    const seed = { thesis: rows };
    const quotes = { CEG: 260, MU: 700, NOW: 900 };
    const { result: lines0 } = await replayTool("get-stocks", "getStocks", { seed, args: LINES_READ, quotes });
    const { result } = await replayTool("get-stocks", "getStocks", { seed, args: BOOK_READ, quotes });
    const { asked, tool } = await getStocksOver(result, lines0);
    const run = runWith(tool);
    const { theBook, bookOnScreen } = await import("./context/the-book");
    const text = (await theBook.analyst!(run as never))!;
    // The table is the first read's own lines, as the account's book prints it; the stocks in a situation are the
    // second read's "### " blocks, under their own heading.
    const [book, work = ""] = text.split("\n\n## Your stocks in a situation\n");
    const ends = ["\n\nEvery holding also inherits", "\n\nEvery watch also inherits", "\n\nWhat each situation asks:", "\n\n### "].map((m) => book.indexOf(m)).filter((i) => i >= 0);
    const sent = { theses: work.split("\n### ").slice(1).map((b) => ({ stock: b.split("\n")[0] })), stocks: book.slice(0, ends.length ? Math.min(...ends) : undefined).split("\n") };
    const table = (bookOnScreen(run) as Promise<{ data: { stocks: { rows: Array<{ ticker: string; status: string; situations: string[] }> } } }>);
    const shown = (await table).data.stocks.rows;

    // Every stock the page draws is a line of the text, with the same status and the same situation, and no other.
    const lines = new Map<string, { status: string; situation: string }>();
    let at = false;
    let head: string[] = [];
    for (const l of sent.stocks) {
      if (/^Theses \(\d+\)$/.test(l)) at = true;
      else if (at && l.startsWith("Stock |")) head = l.split(" | ");
      else if (at) {
        const cells = l.split(" | ");
        lines.set(cells[head.indexOf("Stock")], { status: cells[head.indexOf("Status")], situation: cells[head.indexOf("Situation")] });
      }
    }
    expect(shown.length).toBe(3);
    expect(shown.filter((r) => r.situations.length > 0).map((r) => r.ticker)).toEqual(["CEG"]);
    expect([...lines.keys()].sort()).toEqual(shown.map((r) => r.ticker).sort());
    for (const r of shown) {
      expect(lines.get(r.ticker)?.status).toBe(r.status);
      expect(lines.get(r.ticker)?.situation === "—").toBe(r.situations.length === 0);
    }
    // A stock in a situation is a block in the text too, and only it.
    expect(sent.theses.map((t) => t.stock)).toEqual(shown.filter((x) => x.situations.length > 0).map((x) => x.ticker));
    // Two reads: the table, then the stocks in a situation; the page draws the first.
    expect(asked).toEqual([{ ...LINES_READ, analyst: "a" }, { ...BOOK_READ, analyst: "a" }]);
  });

  it("the saved thread has no get_stocks call: the replay opens with the run's own first message", async () => {
    const ui = convertPersistedToUIMessages(await saved([kickoff]));
    expect(ui.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(JSON.stringify(ui)).not.toContain("get_stocks");
  });

  it("the saved read is what ThesisCardRenderer's read table draws: the stock table, as the event's JSON keeps it", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: LINES_READ, quotes: { CEG: 260 } });
    const shown = normalizeToolResult("get_stocks", JSON.parse(JSON.stringify(result))) as { ok: true; data: { stocks: { rows: Array<{ ticker: string }> } } };
    expect(shown.ok).toBe(true);
    expect(shown.data.stocks.rows.map((r) => r.ticker)).toEqual(["CEG"]);
  });

  it("a stock the table has no line for (a stock just sold, read in its situation) is one more line of the saved book", async () => {
    const { result: lines } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: LINES_READ, quotes: { CEG: 260 } });
    const read = lines as unknown as { data: { stocks: { rows: Array<Record<string, unknown>> } } };
    const sold = { ...read.data.stocks.rows[0], id: "t_sss", ticker: "SSS", status: "sold", situations: ["Just sold"], situationCodes: ["SOLD_ONE_REVIEW"] };
    const work = { ...read, data: { ...read.data, count: 1, detail: "row", stocks: { ...read.data.stocks, rows: [sold] } } };
    const { tool } = await getStocksOver(work, lines);
    const run = runWith(tool);
    const { theBook, bookOnScreen } = await import("./context/the-book");
    await theBook.analyst!(run as never);

    const shown = (await bookOnScreen(run)) as { data: { count: number; stocks: { rows: Array<Record<string, unknown>> } } };
    expect(shown.data.stocks.rows.map((r) => r.ticker)).toEqual(["CEG", "SSS"]);
    expect(shown.data.stocks.rows[1].situationCodes).toEqual(["SOLD_ONE_REVIEW"]);
    expect(shown.data.count).toBe(2);
    // The table's own read is left as it was.
    expect(read.data.stocks.rows.map((r) => r.ticker)).toEqual(["CEG"]);
  });

  it("nothing saved when the run's context never read the book, and asking doesn't read it", async () => {
    const { asked, tool } = await getStocksOver({ ok: true });
    const { bookOnScreen } = await import("./context/the-book");
    expect(await bookOnScreen(runWith(tool))).toBeNull();
    expect(asked).toEqual([]);
  });

  it("nothing saved when the read failed", async () => {
    const { tool } = await getStocksOver({ ok: false, error: "down" });
    const run = runWith(tool);
    const { theBook, bookOnScreen } = await import("./context/the-book");
    expect(await theBook.analyst!(run as never)).toContain("Your book couldn't be read");
    expect(await bookOnScreen(run)).toBeNull();
  });
});

describe("a follow-up on a run saved before Dec 5 (its card in the thread) hands the model its book once, as before", () => {
  const user: Omit<UIMessage, "id"> = { role: "user", parts: [{ type: "text", text: "Run" }] };
  const step: Omit<UIMessage, "id"> = { role: "assistant", parts: [{ type: "step-start" }, { type: "text", text: "Two stocks on the list." }] };
  const card = (output: unknown) => ({ type: "tool-get_stocks", toolCallId: BOOK_CALL_ID, state: "output-available", input: {}, output }) as unknown as UIMessage["parts"][number];

  it("a saved run's card, its own message, is left out", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: BOOK_READ, quotes: { CEG: 260 } });
    const { tool } = await getStocksOver(result);
    const tools = { get_stocks: tool } as unknown as ToolSet;
    const oldCard = [
      { role: "assistant", content: [{ type: "tool-call", toolCallId: BOOK_CALL_ID, toolName: "get_stocks", input: {} }] },
      { role: "tool", content: [{ type: "tool-result", toolCallId: BOOK_CALL_ID, toolName: "get_stocks", output: { type: "json", value: result } }] },
    ];
    const replayed = convertPersistedToUIMessages([kickoff, ...oldCard, { role: "assistant", content: [{ type: "text", text: "Two stocks on the list." }] }]);
    const before = convertPersistedToUIMessages([kickoff, { role: "assistant", content: [{ type: "text", text: "Two stocks on the list." }] }]);
    expect(await historyForModel(replayed, tools)).toEqual(await historyForModel(before, tools));
  });

  it("a live run's card, first in its message, is left out", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: BOOK_READ, quotes: { CEG: 260 } });
    const { tool } = await getStocksOver(result);
    const tools = { get_stocks: tool } as unknown as ToolSet;
    const live = { ...step, parts: [card(result), ...step.parts] };
    expect(await historyForModel([user, live], tools)).toEqual(await historyForModel([user, step], tools));
    expect(withoutBookCard([user, step])).toEqual([user, step]);
  });
});

describe("a live run's stream", () => {
  const modelChunks = (): UIMessageChunk[] => [
    { type: "start" },
    { type: "start-step" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "Two stocks on the list." },
    { type: "text-end", id: "t" },
    { type: "finish-step" },
    { type: "finish" },
  ];
  const streamOf = (chunks: UIMessageChunk[]) => new ReadableStream<UIMessageChunk>({ start: (c) => (chunks.forEach((x) => c.enqueue(x)), c.close()) });
  async function lastMessage(stream: ReadableStream<UIMessageChunk>): Promise<UIMessage> {
    let last: UIMessage | undefined;
    for await (const m of readUIMessageStream({ stream })) last = m;
    return last!;
  }

  it("sends the read first as a data part the page keeps beside the thread: the model's message is unchanged", async () => {
    const onScreen = { ok: true, ui: "thesis-card", summary: "1 thesis", data: { cards: [{ ticker: "CEG" }] }, sources: [] };
    const stream = withShownFirst(streamOf(modelChunks()), onScreen);
    let last: UIMessage | undefined;
    for await (const m of readUIMessageStream({ stream })) last = m;
    const without = await lastMessage(streamOf(modelChunks()));
    expect(last!.parts).toEqual(without.parts);
    // The chunk a live page's useChat hands its onData (AgentChat draws it at the top).
    const chunks: UIMessageChunk[] = [];
    const reader = withShownFirst(streamOf(modelChunks()), onScreen).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
    expect(chunks[0]).toEqual({ type: "data-book", data: onScreen, transient: true });
  });

  it("without a read, the stream is the model's", () => {
    const stream = streamOf(modelChunks());
    expect(withShownFirst(stream, null)).toBe(stream);
  });
});

describe("a trigger run's one stock", () => {
  const stockRun = (get_stocks: unknown): ContextRun => ({
    subject: { kind: "thesis", userId: "u", accountId: "acct", environment: "PAPER", analystId: "a", ticker: "CEG", thesisId: "t_ceg" },
    now: NOW,
    toolset: { get_stocks } as unknown as ToolSet,
  });

  // Its up-front calls as the runner makes them (tactical-run.ts): the stock, then its trades.
  const made = async (get_stocks: unknown) => {
    const { makeCalls } = await import("./engine/calls");
    const { TRIGGER_RUN } = await import("./engine/agents/trigger-run");
    return makeCalls(TRIGGER_RUN, { ...stockRun(get_stocks), toolset: { get_stocks, get_trades: { execute: async () => ({ ok: false }) } } as unknown as ToolSet });
  };

  it("the page gets the stock's up-front read, made once", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: [ceg()] }, args: { tickers: ["CEG"], detail: "row" }, quotes: { CEG: 260 } });
    const { asked, tool } = await getStocksOver(result);
    const { readOf } = await import("./engine/calls");
    expect(readOf(await made(tool), "get_stocks")).toBe(result);
    // By the thesis's id at any status, in full: a stock the fill retired is still the run's (ER-150 item 7 review).
    expect(asked).toEqual([expect.objectContaining({ ids: ["t_ceg"], status: [...THESIS_STATUSES], detail: "full" })]);
  });

  it("nothing for the page when the read failed", async () => {
    const { tool } = await getStocksOver({ ok: false, error: "down" });
    const { readOf } = await import("./engine/calls");
    expect(readOf(await made(tool), "get_stocks")).toBeNull();
  });
});

describe("the saved read (the Agent work tab counts its situations, lib/performance/agent-work.ts)", () => {
  // A new run makes no get_stocks call: the query reads the event the run saved. If the saved read drops a stock's situations, this fails.
  it("keeps the book's table, each stock's id, ticker and situations on its row, and a sold stock's codes", async () => {
    const rows = [
      thesisRow({
        id: "t_ceg", ticker: "CEG", status: "WATCHING", direction: "LONG",
        triggers: [{ id: "t_buy", action: "ENTER", predicate: { watch: "price", is: "above", value: 250 }, rationale: "Buy the reclaim." }],
      }),
      thesisRow({ id: "t_mu", ticker: "MU", status: "HOLDING", direction: "LONG" }),
    ];
    // The book's read on the screen is its table (bookOnScreen): every stock a line.
    const { result } = await replayTool("get-stocks", "getStocks", { seed: { thesis: rows }, args: LINES_READ, quotes: { CEG: 260, MU: 700 } });
    const read = result as { data: Record<string, unknown> };
    const saved = shownPayload(result);
    const d = (saved as { data: Record<string, unknown> }).data;

    const codes = (rs: unknown) => ((rs ?? []) as Array<Record<string, unknown>>).map((r) => [r.id ?? r.thesis_id, r.ticker, r.situations]);
    expect(codes(d.sold_to_review)).toEqual(codes(read.data.sold_to_review));
    for (const r of (d.sold_to_review ?? []) as Array<Record<string, unknown>>) expect(Object.keys(r).every((k) => ["id", "thesis_id", "ticker", "status", "situations"].includes(k))).toBe(true);
    // The one list, whole: each stock's id, ticker and situations on its table row, and no thesis at a line's depth.
    expect(d.stocks).toEqual(read.data.stocks);
    expect(d.detail).toBe("line");
    const table = (d.stocks as { rows: Array<Record<string, unknown>> }).rows;
    expect(codes(table).map(([, ticker]) => ticker).sort()).toEqual(["CEG", "MU"]);
    expect((table.find((r) => r.ticker === "CEG")?.situations as string[]).length).toBeGreaterThan(0);
    for (const r of table) expect(r).not.toHaveProperty("thesis");
    for (const k of ["theses", "quiet_theses", "cards"]) expect(d).not.toHaveProperty(k);
    expect(JSON.stringify(saved).length).toBeLessThan(JSON.stringify(result).length);
  });
});

// Last: its stand-in database stays registered for the rest of the file.
describe("the run's event", () => {
  it("saves the screen's read once on the run, and the page reads it back", async () => {
    const onScreen = { ok: true, ui: "thesis-card", summary: "1 thesis", data: { cards: [{ ticker: "CEG" }] }, sources: [] };
    const { rows, saveShown, shownOn } = await events();
    await saveShown("run_morning", onScreen);
    // A retry, or the page opened again, keeps the first.
    await saveShown("run_morning", { ...onScreen, summary: "again" });
    expect(rows).toEqual([expect.objectContaining({ runId: "run_morning", type: SHOWN_EVENT, payload: onScreen })]);
    expect(await shownOn("run_morning")).toEqual(onScreen);
    expect(await shownOn("another_run")).toBeNull();
  });

  it("saves nothing without a read or a run", async () => {
    const { rows, saveShown } = await events();
    await saveShown("run_morning", null);
    await saveShown(null, { ok: true });
    expect(rows).toEqual([]);
  });
});
