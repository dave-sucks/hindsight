/**
 * The 8 PM Portfolio Digest is a run Dave can open: its thread is the
 * digest, and beside it is the request the model was sent, exactly as it
 * went over the wire, the snapshot among its parts. Through the job's own
 * handler, on the agent runner, with a stand-in snapshot; only the database,
 * the snapshot's loader and OpenAI's endpoint are stood in for.
 */
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import type { RequestRecord, viewOfRecord as ViewOf } from "@/lib/agent/run-requests";

type Handler = (ctx: { step: { run: (name: string, fn: () => unknown) => Promise<unknown> } }) => Promise<unknown>;
type Row = { runId: string; role: string; content: string };

type Event = { runId: string; type: string; title: string; message?: string };

/** A Responses API reply that is `text` (the digest is on the Responses API since ER-132, for OpenAI's own search). */
const says = (text: string) => async () =>
  new Response(JSON.stringify({ id: "r", object: "response", created_at: 1, model: "gpt-5.4", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

/** The nth item of the request's input as text: the instructions, then the first message. */
/** The nth item sent; the first message is the last, after its up-front calls and their replies. */
const said = (body: { input: Array<{ content: string | Array<{ text: string }> }> }, n: number): string => {
  const c = body.input[n < 0 ? body.input.length + n : n].content;
  return typeof c === "string" ? c : c.map((p) => p.text).join("");
};

async function runTheJob(reply: () => Promise<Response>, writeup: { message: string; createdAt: Date } | null = null) {
  const sent: unknown[] = [];
  const rows: Row[] = [];
  const runCreate = jest.fn(async (_a: unknown) => ({ id: "run_digest" }));
  const runUpdate = jest.fn(async (_a: unknown) => ({ count: 1 }));
  // The run's events; its write-up among them (lib/agent/writeups.ts).
  const events: Event[] = [];
  let handler: Handler | null = null;
  let viewOfRecord: typeof ViewOf | null = null;
  const realFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "sk-test";
  globalThis.fetch = (async (_url: string, init?: RequestInit) => (sent.push(JSON.parse(String(init?.body))), reply())) as typeof fetch;
  // The run's tools import lazily while the job runs, after the isolation below has ended: start each run from an empty registry.
  jest.resetModules();
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (c: { id: string }, _t: unknown, h: Handler) => (c.id === "portfolio-digest" && (handler = h), {}), send: async () => undefined } }));
    jest.doMock("@/lib/prisma", () => ({
      prisma: {
        researchRun: {
          findMany: async () => [{ accountId: "account_live", environment: "LIVE" }],
          create: runCreate,
          updateMany: runUpdate,
          findUnique: async () => ({ parameters: {} }),
          update: runUpdate,
        },
        position: { findMany: async () => [] },
        order: { findMany: async () => [] },
        agentConfig: { findMany: async () => [{ accountId: "account_live", tradingEnvironment: "LIVE" }] },
        runEvent: {
          create: async ({ data }: { data: Event }) => (events.push(data), data),
          findFirst: async () => null,
          // The Portfolio Manager's newest write-up in this book: its id and mode, then its text.
          findMany: async (q: { where: { id?: unknown } }) =>
            !writeup
              ? []
              : q.where.id
                ? [{ runId: "run_pm", title: "Portfolio Manager write-up", message: writeup.message, createdAt: writeup.createdAt, run: { mode: "PORTFOLIO_MANAGER" } }]
                : [{ id: "w_pm", run: { mode: "PORTFOLIO_MANAGER" } }],
        },
        runMessage: {
          create: async ({ data }: { data: Row }) => (rows.push(data), data),
          // As the database would: the thread's save replaces the rows its where matches.
          deleteMany: async ({ where }: { where: { runId: string; role?: { not: string } } }) => {
            const gone = rows.filter((r) => r.runId === where.runId && (!where.role || r.role !== where.role.not));
            for (const r of gone) rows.splice(rows.indexOf(r), 1);
            return { count: gone.length };
          },
        },
        $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
      },
    }));
    jest.doMock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: async () => STANDIN_SNAPSHOT }));
    jest.doMock("@/lib/auth/account", () => ({ getOwnerUserId: async () => "user_owner" }));
    await import("./portfolio-digest");
    ({ viewOfRecord } = await import("@/lib/agent/run-requests"));
  });
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
  try {
    await handler!({ step: { run: async (_name, fn) => fn() } });
  } finally {
    globalThis.fetch = realFetch;
  }
  for (const m of ["@/lib/inngest/client", "@/lib/prisma", "@/lib/portfolio/load-snapshot", "@/lib/auth/account"]) jest.dontMock(m);
  const record = JSON.parse(rows.find((r) => r.role === "request")!.content) as RequestRecord;
  const thread = JSON.parse(rows.find((r) => r.role === "thread")?.content ?? "[]") as Array<{ role: string; content: unknown }>;
  return { sent, rows, record, thread, runCreate, runUpdate, writeups: events.filter((e) => e.type === "writeup"), view: viewOfRecord!(record) };
}

afterEach(() => jest.restoreAllMocks());

const DIGEST = "The book is two holdings and mostly cash.";
const HOUR = 60 * 60 * 1000;
const WRITEUP = "Mostly cash, and nothing waiting ranks above holding it. I proposed no trade.";

describe("the 8 PM Portfolio Digest's run", () => {
  it("is opened for the owner as a read-only run", async () => {
    const { runCreate } = await runTheJob(says(DIGEST));
    expect(runCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: "user_owner", accountId: "account_live", mode: "PORTFOLIO_DIGEST", environment: "LIVE", status: "RUNNING" }) }),
    );
  });

  it("keeps the request exactly as it went over the wire, and the thread is the digest", async () => {
    const { sent, rows, record, thread, runUpdate, writeups } = await runTheJob(says(DIGEST));
    expect(sent).toHaveLength(1);
    // The record is kept first; saving the thread after it leaves it.
    expect(rows.map((r) => r.role)).toEqual(["request", "thread"]);
    expect(record).toMatchObject({ v: 1, call: "Main", source: "portfolio-digest", model: "gpt-5.4" });
    expect(record.requests).toEqual(sent);
    // The thread opens with its up-front reads (ER-189 PR E), then the digest: its first message is all context, in the Context panel.
    const calls = (thread[0] as { role: string; content: Array<{ type: string; toolName?: string }> });
    expect(calls.role).toBe("assistant");
    expect(calls.content.filter((p) => p.type === "tool-call").map((p) => p.toolName)).toEqual(["get_positions", "get_trades"]);
    expect(thread.at(-1)).toEqual(expect.objectContaining({ role: "assistant", content: [expect.objectContaining({ type: "text", text: DIGEST })] }));
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "run_digest" }), data: expect.objectContaining({ status: "COMPLETE" }) }));
    // Its reply is its write-up, kept on its run by the runner, for the home page (lib/agent/writeups.ts).
    expect(writeups).toEqual([{ runId: "run_digest", type: "writeup", title: "Portfolio digest write-up", message: DIGEST }]);
  });

  it("shows in its Context panel part by part, in the order sent, adding up to what was sent", async () => {
    // The Portfolio Manager wrote on the digest's day (the snapshot's), that afternoon: the owner reads it on the home page, so it is no part of the digest's request.
    const { sent, view } = await runTheJob(says(DIGEST), { message: WRITEUP, createdAt: new Date(new Date(STANDIN_SNAPSHOT.at).getTime() - 4 * HOUR) });
    const body = sent[0] as { input: Array<{ content: string | Array<{ text: string }> }> };
    // One row per part the agent engine built: its own text, its up-front reads (the account and the trades waiting, ER-189 PR E), then its context: the date line and our stocks. Then its tools.
    expect(view.categories.map((c) => [c.group, c.name, c.part])).toEqual([
      ["Instructions", "Its instructions (portfolio-digest.md)", "job"],
      ["Context", "Its reads before it starts", "read"],
      ["Context", "The date and account", "read"],
      ["Context", "Our stocks", "read"],
      ["Tools", "Tool menu", "tools"],
    ]);
    expect(said(body, -1)).not.toContain(WRITEUP);
    expect(view.categories[0].sections[0].text).toBe(said(body, 0));
    // Its reads: each call and its reply, as sent between its instructions and its first message.
    expect(view.categories[1].sections[0].text).toBe(body.input.slice(1, -1).map((m) => JSON.stringify(m)).join("\n\n"));
    expect([2, 3].map((i) => view.categories[i].sections[0].text).join("\n\n")).toBe(said(body, -1));
    // The blank lines between the reads are sent and aren't a part. The tool menu is its own row, beside the text.
    const text = view.categories.filter((c) => c.part !== "tools");
    const sentText = said(body, 0).length + view.categories[1].chars + said(body, -1).length;
    expect(text.reduce((n, c) => n + c.chars, 0) + 2).toBe(sentText);
    expect(view.chars - view.categories[4].chars + 2).toBe(sentText);
    expect(view.raw).toEqual(body);
    expect(view.rawChars).toBe(JSON.stringify(body).length);
  });

  it("on a day the Portfolio Manager didn't write, its older write-up is not sent and has no row (expert review F1-33)", async () => {
    // Its last was the day before the digest's.
    const { sent, view } = await runTheJob(says(DIGEST), { message: WRITEUP, createdAt: new Date(new Date(STANDIN_SNAPSHOT.at).getTime() - 28 * HOUR) });
    const body = sent[0] as { input: Array<{ content: string | Array<{ text: string }> }> };
    expect(view.categories.map((c) => [c.group, c.name, c.part])).toEqual([
      ["Instructions", "Its instructions (portfolio-digest.md)", "job"],
      ["Context", "Its reads before it starts", "read"],
      ["Context", "The date and account", "read"],
      ["Context", "Our stocks", "read"],
      ["Tools", "Tool menu", "tools"],
    ]);
    expect(said(body, -1)).not.toMatch(/Portfolio Manager/);
    expect(said(body, -1)).not.toContain(WRITEUP);
    // And with no write-up at all, the same.
    const none = await runTheJob(says(DIGEST));
    expect(none.view.categories.map((c) => c.name)).not.toContain("What the Portfolio Manager wrote today");
  });

  it("a second run on the same day keeps its own write-up beside the first; the home page reads the newest", async () => {
    const first = await runTheJob(says("Written by hand at 4:23."));
    const second = await runTheJob(says("Written on schedule at 8."));
    expect([...first.writeups, ...second.writeups].map((w) => w.message)).toEqual(["Written by hand at 4:23.", "Written on schedule at 8."]);
  });

  it("ends FAILED when the model call fails, with why kept on the run, and keeps no write-up: the home page keeps the last one written", async () => {
    const { record, runUpdate, writeups } = await runTheJob(async () => new Response(JSON.stringify({ error: { message: "Bad request" } }), { status: 400, headers: { "content-type": "application/json" } }));
    expect(record.requests).toHaveLength(1);
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }));
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { parameters: { error: "Bad request" } } }));
    expect(writeups).toEqual([]);
  });
});
