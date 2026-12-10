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

type Digest = { key: string; narrative: string; createdAt: Date };
type Upsert = { where: unknown; create: { narrative: string }; update: Record<string, unknown> };

/** `digests` is the PortfolioDigest table, kept across runs: an upsert updates the row its where matches, or adds one stamped now (the column's default). */
/** A Responses API reply that is `text` (the digest is on the Responses API since ER-132, for OpenAI's own search). */
const says = (text: string) => async () =>
  new Response(JSON.stringify({ id: "r", object: "response", created_at: 1, model: "gpt-5.4", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }], usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

/** The nth item of the request's input as text: the instructions, then the first message. */
const said = (body: { input: Array<{ content: string | Array<{ text: string }> }> }, n: number): string => {
  const c = body.input[n].content;
  return typeof c === "string" ? c : c.map((p) => p.text).join("");
};

async function runTheJob(reply: () => Promise<Response>, digests: Digest[] = [], writeup: { message: string; createdAt: Date } | null = null) {
  const sent: unknown[] = [];
  const rows: Row[] = [];
  const runCreate = jest.fn(async (_a: unknown) => ({ id: "run_digest" }));
  const runUpdate = jest.fn(async (_a: unknown) => ({ count: 1 }));
  const upsert = jest.fn(async (a: Upsert) => {
    const key = JSON.stringify(a.where);
    const hit = digests.find((d) => d.key === key);
    if (hit) Object.assign(hit, a.update);
    else digests.push({ key, createdAt: new Date(), ...a.create });
    return {};
  });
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
        portfolioDigest: { upsert },
        // The Portfolio Manager's newest write-up in this book.
        runEvent: { findFirst: async () => writeup },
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
  return { sent, rows, record, thread, runCreate, runUpdate, upsert, view: viewOfRecord!(record) };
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
    const { sent, rows, record, thread, runUpdate, upsert } = await runTheJob(says(DIGEST));
    expect(sent).toHaveLength(1);
    // The record is kept first; saving the thread after it leaves it.
    expect(rows.map((r) => r.role)).toEqual(["request", "thread"]);
    expect(record).toMatchObject({ v: 1, call: "Main", source: "portfolio-digest", model: "gpt-5.4" });
    expect(record.requests).toEqual(sent);
    // Its first message is all context (the snapshot, in the Context panel), so the thread opens with the digest.
    expect(thread).toEqual([expect.objectContaining({ role: "assistant", content: [expect.objectContaining({ type: "text", text: DIGEST })] })]);
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "run_digest" }), data: expect.objectContaining({ status: "COMPLETE" }) }));
    // What the digest says and where it is saved are as before.
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ narrative: DIGEST, model: "gpt-5.4", facts: STANDIN_SNAPSHOT }) }));
  });

  it("shows in its Context panel part by part, in the order sent, adding up to what was sent", async () => {
    // The Portfolio Manager wrote on the digest's day (the snapshot's), that afternoon.
    const { sent, view } = await runTheJob(says(DIGEST), [], { message: WRITEUP, createdAt: new Date(new Date(STANDIN_SNAPSHOT.at).getTime() - 4 * HOUR) });
    const body = sent[0] as { input: Array<{ content: string | Array<{ text: string }> }> };
    // One row per part the agent engine built: its own text, then its context: the date line, the portfolio and what the Portfolio Manager wrote today (expert review F1-33). Then its tools.
    expect(view.categories.map((c) => [c.group, c.name, c.part])).toEqual([
      ["Instructions", "Its instructions (portfolio-digest.md)", "job"],
      ["Context", "The date and account", "read"],
      ["Context", "The portfolio", "portfolio"],
      ["Context", "What the Portfolio Manager wrote today", "read"],
      ["Tools", "Tool menu", "tools"],
    ]);
    expect(view.categories[3].sections[0].text).toBe(`## What the Portfolio Manager wrote today\n${WRITEUP}`);
    expect(view.categories[0].sections[0].text).toBe(said(body, 0));
    expect([1, 2, 3].map((i) => view.categories[i].sections[0].text).join("\n\n")).toBe(said(body, 1));
    // The blank lines between the reads are sent and aren't a part. The tool menu is its own row, beside the text.
    const text = view.categories.filter((c) => c.part !== "tools");
    expect(text.reduce((n, c) => n + c.chars, 0) + 4).toBe(said(body, 0).length + said(body, 1).length);
    expect(view.chars - view.categories[4].chars + 4).toBe(said(body, 0).length + said(body, 1).length);
    expect(view.raw).toEqual(body);
    expect(view.rawChars).toBe(JSON.stringify(body).length);
  });

  it("on a day the Portfolio Manager didn't write, its older write-up is not sent and has no row (expert review F1-33)", async () => {
    // Its last was the day before the digest's.
    const { sent, view } = await runTheJob(says(DIGEST), [], { message: WRITEUP, createdAt: new Date(new Date(STANDIN_SNAPSHOT.at).getTime() - 28 * HOUR) });
    const body = sent[0] as { input: Array<{ content: string | Array<{ text: string }> }> };
    expect(view.categories.map((c) => [c.group, c.name, c.part])).toEqual([
      ["Instructions", "Its instructions (portfolio-digest.md)", "job"],
      ["Context", "The date and account", "read"],
      ["Context", "The portfolio", "portfolio"],
      ["Tools", "Tool menu", "tools"],
    ]);
    expect(said(body, 1)).not.toMatch(/Portfolio Manager/);
    expect(said(body, 1)).not.toContain(WRITEUP);
    // And with no write-up at all, the same.
    const none = await runTheJob(says(DIGEST));
    expect(none.view.categories.map((c) => c.name)).not.toContain("What the Portfolio Manager wrote today");
  });

  it("a second run on the same day saves its own text and its own written time", async () => {
    const digests: Digest[] = [];
    // Thu Nov 12: by hand at 4:23 PM ET, then on schedule at 8:00 PM ET.
    jest.useFakeTimers({ now: new Date("2026-11-12T21:23:00Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask"] });
    try {
      await runTheJob(says("Written by hand at 4:23."), digests);
      jest.setSystemTime(new Date("2026-11-13T01:00:00Z"));
      await runTheJob(says("Written on schedule at 8."), digests);
    } finally {
      jest.useRealTimers();
    }
    expect(digests).toEqual([expect.objectContaining({ narrative: "Written on schedule at 8.", createdAt: new Date("2026-11-13T01:00:00Z") })]);
  });

  it("ends FAILED when the model call fails, with why kept on the run; the digest is the plain facts, as before", async () => {
    const { record, runUpdate, upsert } = await runTheJob(async () => new Response(JSON.stringify({ error: { message: "Bad request" } }), { status: 400, headers: { "content-type": "application/json" } }));
    expect(record.requests).toHaveLength(1);
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }));
    expect(runUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { parameters: { error: "Bad request" } } }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ model: "fallback" }) }));
  });
});
