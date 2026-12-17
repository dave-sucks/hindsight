/**
 * replay.ts — run a tool's REAL entry point against production-shaped rows
 * (DAV-311).
 *
 * ```ts
 * const { refused, refusal, db } = await replayTool("update-thesis", "updateThesis", {
 *   seed: { thesis: [thesisRow({ ticker: "SMMT", status: "RETIRED", retiredReason: "SOLD" })] },
 *   args: { thesis_id: "thesis_replay", rationale: "Letting it go." },
 * });
 * expect(refused).toBe(false);
 * expect(db.store.thesisUpdate).toHaveLength(1);
 * ```
 *
 * Assert on `refused`, never on `result.ok` — see the `Replay` type below.
 *
 * Three lines instead of forty-five of `jest.mock`. That price is the whole
 * point: the reason four dead rules shipped green is that testing the real
 * path cost more than testing a helper, so the helper is what got tested.
 *
 * ── How it avoids the hoisting problem ────────────────────────────────────
 *
 * `jest.mock` is hoisted to the top of the file, so a helper cannot call it
 * on the test's behalf. `jest.doMock` is not hoisted — it registers at call
 * time — so this runs inside `jest.isolateModulesAsync`, registers the doubled
 * edges, and only then imports the tool. The tool and everything it pulls in
 * are loaded fresh against those doubles, and the registry is restored after.
 * Nothing is required of the test file: no import ordering, no top-level
 * mocks, no reset boilerplate.
 *
 * ── What is doubled, and what is emphatically not ─────────────────────────
 *
 * Doubled: the database, the price vendors, Inngest, and the clock if you
 * pass one. Those are edges — a test cannot reach them and their answers are
 * not the thing under test.
 *
 * NOT doubled: every rule, gate and pure module in between.
 * `checkStatusTransition`, `resolveThesisLadder`, `applyTriggerOps`,
 * `writeThesisUpdate`, the sizing band — all real, all running
 * against the in-memory store. That is the property that makes a replay test
 * worth writing: it fails when the wiring is wrong, not only when the leaf
 * arithmetic is wrong.
 */

import { prismaDouble, type PrismaDouble, type StoreSeed } from "@/lib/replay/prisma-double";
import {
  REPLAY_ACCOUNT_ID,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
  REPLAY_USER_ID,
} from "@/lib/replay/rows";

export interface ReplayOptions {
  /** Rows in the database before the tool runs. */
  seed?: StoreSeed;
  /** The tool's arguments, exactly as the model would send them. */
  args?: Record<string, unknown>;
  /** ToolContext overrides — analystId, runMode, runId … */
  ctx?: Record<string, unknown>;
  /**
   * Live price per ticker, printed "now" on both vendors' doubles. Absent ⇒
   * the quote vendors return nothing.
   */
  quotes?: Record<string, number>;
  /** Extra modules to double, e.g. `{ "@/lib/alpaca": () => ({ … }) }`. */
  mocks?: Record<string, () => unknown>;
  /** The broker account's equity, and the account's value (lib/portfolio/load-account-value.ts). Absent ⇒ $100,000. */
  equity?: number;
  /** Alpaca's `cash` for the account (default $40,000); null is a cash read that fails. */
  cash?: number | null;
  /**
   * The owner's answer when the call asks him first (the SDK's `needsApproval`, lib/agent/owners-yes.ts): true runs
   * it with his Approve in its messages, as the SDK runs an approved call; absent or false leaves it unrun, as a
   * wait or his Deny does.
   */
  approve?: boolean;
}

/** What a tool hands back — `ToolResult`, narrowed here to what tests read. */
export interface ReplayResult {
  ok: boolean;
  summary?: string;
  error?: string;
  data?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface Replay {
  /** The raw envelope, for the rare assertion the fields below cannot make. */
  result: ReplayResult;
  /** Every order the tool tried to send: the broker function and its arguments (keys, book). The send itself still throws. */
  sends: Array<{ fn: string; args: unknown[] }>;
  /**
   * Did a gate refuse the call?
   *
   * Read this, never `result.ok`. The envelope's top-level `ok` means "the
   * tool ran without throwing" and is `true` on every refusal — so
   * `expect(result.ok).toBe(true)` passes on a rejected call. That is the
   * same class of trap this harness exists to remove, so it is not left
   * lying in the harness itself.
   */
  refused: boolean;
  /**
   * The tool threw. `defineTool` catches every exception and returns an
   * `ok: false` envelope with no `data`, so a crashed tool is otherwise
   * shaped exactly like a clean one and `refused` stays false — a test can
   * assert its way through a tool that never ran a line of its own logic.
   * Every complete_run replay test did precisely that until 2026-09-26.
   *
   * A tool that swallows its own exception will NOT show up here. That is
   * a property of the tool, not the harness.
   */
  crashed: boolean;
  /** The gate's own code and message when it refused; null when it did not. */
  refusal: { error: string; message: string } | null;
  /** The store after the run — assert the rows the tool actually wrote. */
  db: PrismaDouble;
  /** Every database call the tool made, in order. */
  calls: string[];
  /** What the model reads of the result: the tool's `forModel` copy when it has one, else the result itself. */
  modelSaw: unknown;
  /** The tool's module as this case loaded it, for its pure helpers after the case (a database read from it throws). */
  loaded: unknown;
  /** What the call asked the owner before it ran (lib/agent/owners-yes.ts); null when it ran without asking. */
  asked: { ask: string; why?: string } | null;
  /** Whether the call ran: one that asked runs only on the owner's Approve (`approve`). */
  ran: boolean;
}

/** The call's id in a replay, and the SDK's record of the owner's Approve on it. */
const REPLAY_CALL_ID = "call_replay";
const ownersApprove = (toolName: string, input: unknown) => [
  { role: "assistant", content: [{ type: "tool-call", toolCallId: REPLAY_CALL_ID, toolName, input }, { type: "tool-approval-request", approvalId: "approval_replay", toolCallId: REPLAY_CALL_ID }] },
  { role: "tool", content: [{ type: "tool-approval-response", approvalId: "approval_replay", approved: true }] },
];

/**
 * The refusal, read the way the wrapper reads it — all three protocols
 * (`{ ok: false }`, `{ status: "FAILED", note }`, `{ success: false }`).
 * The first version of this read only `ok: false`, so a refused
 * record_thesis ("no provenance provided", status FAILED) came back
 * `refused: false` — the exact trap this harness exists to remove, found
 * 2026-09-25 when a test "passed" on a refused mint.
 */
type Classifier = Pick<typeof import("@/lib/agent/gate-rejections"), "detectGateRejection" | "detailFromData">;

function readRefusal(r: ReplayResult, { detectGateRejection, detailFromData }: Classifier): { error: string; message: string } | null {
  if (r?.ok === false) {
    return { error: String(r.error ?? "tool_error"), message: String(r.summary ?? "") };
  }
  const data = r?.data as Record<string, unknown> | undefined;
  const hit = detectGateRejection(data);
  if (!hit) return null;
  return {
    error: hit.gateCode ?? String(data?.error ?? "refused"),
    message: detailFromData(data) ?? String(data?.message ?? r.summary ?? ""),
  };
}

function quoteStub(quotes: Record<string, number>) {
  return (symbol: string) => {
    const c = quotes[symbol?.toUpperCase?.() ?? symbol];
    if (c == null) return null;
    // `t` is seconds and load-bearing: quote-age refuses a buy on a stale
    // one, so a replay quote is always "now" unless a test says otherwise.
    return { c, d: 0, dp: 0, h: c, l: c, o: c, pc: c, t: Math.floor(Date.now() / 1000) };
  };
}

/**
 * Alpaca's snapshot for a replay price: the latest trade printed now, today's
 * bar around it, and a prior close equal to it. The real
 * lib/market-data/live-quote reads this — only the vendor is doubled.
 */
function snapshotStub(quotes: Record<string, number>) {
  return (symbols: string[]) => {
    const now = new Date();
    const day = (d: Date) => `${d.toLocaleDateString("en-CA", { timeZone: "America/New_York" })}T04:00:00Z`;
    return Object.fromEntries(
      symbols
        .map((s) => [s?.toUpperCase?.() ?? s, quotes[s?.toUpperCase?.() ?? s]] as const)
        .filter(([, c]) => c != null)
        .map(([s, c]) => [
          s,
          {
            latestTrade: { p: c, t: now.toISOString() },
            dailyBar: { t: day(now), o: c, h: c, l: c, c, v: 1_000_000 },
            prevDailyBar: { t: day(new Date(now.getTime() - 86_400_000)), o: c, h: c, l: c, c, v: 1_000_000 },
          },
        ]),
    );
  };
}

/** Every read of an ended case's database in this test, kept so one the code under test caught still fails it. */
const endedReads: string[] = [];

const endedReadError = (reads: string) =>
  new Error(
    `[replay] a module loaded outside the replay read an ended case's database (${reads}): it keeps that case's ` +
      `rows for every case after it. Load it inside the replay (replayTool, replayRead, a mocks factory) and check ` +
      `the case's own db, calls or modelSaw after it.`,
  );

if (typeof afterEach === "function") {
  afterEach(() => {
    if (endedReads.length > 0) throw endedReadError([...new Set(endedReads.splice(0))].join(", "));
  });
}

/**
 * Registers `db` as `@/lib/prisma` behind a stand-in that throws once the case ends: Jest keeps a mock loaded outside
 * the replay for every later case, which would read this case's rows and could pass on them. Tests keep the raw `db`.
 */
export function registerDatabase(db: object): { end: () => void } {
  let ended = false;
  const live = (key: PropertyKey) => {
    if (!ended) return;
    const read = `prisma.${String(key)}`;
    endedReads.push(read);
    throw endedReadError(read);
  };
  const prisma = new Proxy(db, {
    get: (t, key, r) => (live(key), Reflect.get(t, key, r)),
    has: (t, key) => (live(key), Reflect.has(t, key)),
    set: (t, key, v, r) => (live(key), Reflect.set(t, key, v, r)),
  });
  jest.doMock("@/lib/prisma", () => ({ prisma }));
  return { end: () => { ended = true; } };
}

/**
 * Registers the doubled edges (the database, the price vendors, Inngest, any extra) for a module loaded after it. A
 * replayed tool also gets the stocks' data at row or full doubled (`readStockData`, which reads Nasdaq and the SEC
 * beyond the vendors above): a line a stock in its place. A replayed reader of it reads the real one.
 */
function registerDoubles(db: PrismaDouble, opts: ReplayOptions, sends: Replay["sends"], tool = false): { end: () => void } {
  const quotes = opts.quotes ?? {};
    const database = registerDatabase(db);
    jest.doMock("@/lib/actions/finnhub.actions", () => ({
      getStockQuote: jest.fn(async (s: string) => quoteStub(quotes)(s)),
      getCompanyProfile: jest.fn(async () => null),
      getCompanyNews: jest.fn(async () => []),
    }));
    jest.doMock("@/lib/alpaca", () => ({
      getLatestPrices: jest.fn(async (syms: string[]) =>
        Object.fromEntries(syms.map((s) => [s, quotes[s?.toUpperCase?.() ?? s]]).filter(([, v]) => v != null)),
      ),
      getLatestPrice: jest.fn(async (s: string) => quotes[s?.toUpperCase?.() ?? s] ?? null),
      MARKET_DATA_FEED: "sip",
      getSnapshots: jest.fn(async (syms: string[]) => snapshotStub(quotes)(syms)),
      getTodaySessionBars: jest.fn(async () => ({})),
      getBars: jest.fn(async () => []),
      getAccount: jest.fn(async () => ({
        equity: String(opts.equity ?? 100000), cash: opts.cash === null ? "unreadable" : String(opts.cash ?? 40000), buying_power: "80000", portfolio_value: String(opts.equity ?? 100000),
      })),
      getPositions: jest.fn(async () => []),
      getOrder: jest.fn(async () => null),
      getOrderByClientOrderId: jest.fn(async () => null),
      getAllPositions: jest.fn(async () => []),
      getPosition: jest.fn(async () => null),
      getOpenOrders: jest.fn(async () => []),
      getLatestPricesWithMeta: jest.fn(async (syms: string[]) => {
        const priced = syms.filter((s) => quotes[s?.toUpperCase?.() ?? s] != null);
        const at = new Date().toISOString();
        return {
          prices: Object.fromEntries(priced.map((s) => [s, quotes[s.toUpperCase()]])),
          sources: Object.fromEntries(syms.map((s) => [s, priced.includes(s) ? "alpaca" : "missing"])),
          asOf: Object.fromEntries(priced.map((s) => [s, at])),
          fetchedAt: at,
        };
      }),
      getDailyBars: jest.fn(async () => ({ feed: "sip", bars: [] })),
      ...Object.fromEntries(
        // The write side, by its real export names. A replay that reaches a
        // broker throws — silence here would be the worst possible failure
        // for a harness whose whole job is to stop silent wrongness.
        ["placeMarketOrder", "closePosition", "closePositionPartial", "cancelOrder"].map(
          (name) => [
            name,
            jest.fn(async (...args: unknown[]) => {
              sends.push({ fn: name, args });
              throw new Error(`[replay] ${name} reached the broker — a replay must never place or cancel a real order`);
            }),
          ],
        ),
      ),
    }));
    // Finnhub, the one vendor call every helper shares. Without this a
    // replay reached finnhub.io for real (load-account-risk's profile2 on
    // every buy): a live call, a spent slot of the shared key's minute, and
    // an answer the test never chose. A quote answers from `quotes`; every
    // other path answers empty, the way a refused vendor does.
    jest.doMock("@/lib/agent/research-helpers", () => ({
      ...jest.requireActual("@/lib/agent/research-helpers"),
      finnhub: jest.fn(async (path: string) => {
        const symbol = path.startsWith("/quote") ? decodeURIComponent(path.match(/symbol=([^&]+)/)?.[1] ?? "") : null;
        const quote = symbol ? quoteStub(quotes)(symbol) : null;
        return quote ? { data: quote } : { data: null, error: "replay: no vendor" };
      }),
    }));
    jest.doMock("@/lib/inngest/client", () => ({
      inngest: { createFunction: jest.fn(() => ({})), send: jest.fn(async () => undefined) },
    }));
    // The account's value (lib/portfolio/load-account-value.ts): the broker's cash and shares at the app's prices. The
    // double broker holds no shares, so the value is the case's own `equity`, as it was when the reads divided by it.
    jest.doMock("@/lib/portfolio/load-account-value", () => ({
      loadAccountValue: jest.fn(async () => opts.equity ?? 100000),
    }));
    if (tool) {
      jest.doMock("@/lib/agent/tools/get-stock-data", () => ({
        ...jest.requireActual("@/lib/agent/tools/get-stock-data"),
        readStockData: jest.fn(async (tickers: string[]) => ({
          stocks: [...new Set(tickers.map((t) => t.toUpperCase()))].map((t) => ({ ticker: t, text: `# $${t}\n\nIts data: not read in a replay.` })),
          more: null,
        })),
      }));
    }
    for (const [path, factory] of Object.entries(opts.mocks ?? {})) {
      jest.doMock(path, factory);
    }
    return database;
}

/** Runs one replay case in its own module sandbox, and ends its database when the case ends, however it ends. */
async function inCase(db: PrismaDouble, opts: ReplayOptions, sends: Replay["sends"], run: () => Promise<void>, tool = false): Promise<void> {
  let end: () => void = () => {};
  try {
    await jest.isolateModulesAsync(async () => {
      end = registerDoubles(db, opts, sends, tool).end;
      await run();
    });
  } finally {
    end();
  }
}

/**
 * Run `toolModule`'s exported tool through its real `execute`.
 *
 * `toolModule` is the basename under `lib/agent/tools/` ("update-thesis") and
 * `exportName` its export ("updateThesis"). Strings rather than a direct
 * import on purpose: the module has to be imported AFTER the doubles are
 * registered, which means importing it here, not in the test file.
 */
export async function replayTool(
  toolModule: string,
  exportName: string,
  opts: ReplayOptions = {},
): Promise<Replay> {
  const db = prismaDouble(opts.seed);
  const sends: Replay["sends"] = [];
  let result: ReplayResult = { ok: false, error: "replay did not run" };
  let refusal: { error: string; message: string } | null = null;
  let modelSaw: unknown = undefined;
  let asked: Replay["asked"] = null;
  let ran = false;
  let loaded: unknown = {};

  await inCase(db, opts, sends, async () => {
    const mod = (await import(`@/lib/agent/tools/${toolModule}`)) as Record<string, unknown>;
    loaded = mod;
    const factory = mod[exportName];
    if (typeof factory !== "function") {
      throw new Error(
        `[replay] lib/agent/tools/${toolModule} has no exported tool "${exportName}" ` +
          `(found: ${Object.keys(mod).join(", ") || "nothing"})`,
      );
    }

    const ctx = {
      runId: REPLAY_RUN_ID,
      userId: REPLAY_USER_ID,
      accountId: REPLAY_ACCOUNT_ID,
      analystId: REPLAY_ANALYST_ID,
      runMode: "MORNING_PLAN",
      runEnvironment: "PAPER" as const,
      groupId: (phase: string) => phase,
      ...opts.ctx,
    };

    const tool = (factory as (c: unknown) => {
      execute: (a: unknown, call?: { toolCallId: string; messages: unknown[] }) => Promise<unknown>;
      toModelOutput?: (o: { output: unknown; input: unknown }) => { value: unknown } | Promise<{ value: unknown }>;
      needsApproval?: (a: unknown, call: { toolCallId: string; messages: unknown[] }) => Promise<boolean>;
      ownersAsk?: (toolCallId: string) => Replay["asked"] | undefined;
    })(ctx);
    if (typeof tool?.execute !== "function") {
      throw new Error(`[replay] "${exportName}" is not a defineTool factory — no execute()`);
    }
    // The SDK asks first when the tool says so, and runs the call only on the owner's Approve.
    const waits = typeof tool.needsApproval === "function" && (await tool.needsApproval(opts.args ?? {}, { toolCallId: REPLAY_CALL_ID, messages: [] }));
    asked = waits ? (tool.ownersAsk?.(REPLAY_CALL_ID) ?? null) : null;
    if (waits && opts.approve !== true) return;
    ran = true;
    result = (await tool.execute(opts.args ?? {}, waits ? { toolCallId: REPLAY_CALL_ID, messages: ownersApprove(exportName, opts.args ?? {}) } : undefined)) as ReplayResult;
    modelSaw = tool.toModelOutput ? (await tool.toModelOutput({ output: result, input: opts.args ?? {} })).value : result;
    // The wrapper's own classifier, loaded here so its prisma import sees
    // the double rather than the real client.
    const classifier = (await import("@/lib/agent/gate-rejections")) as Classifier;
    refusal = readRefusal(result, classifier);
  }, true);

  const crashed =
    ran &&
    result != null &&
    result.ok === false &&
    typeof result.error === "string" &&
    (result as { data?: unknown }).data === undefined;
  return { result, refused: refusal !== null, refusal, crashed, db, calls: db.calls, sends, modelSaw, asked, ran, loaded };
}

/**
 * A plain reader (no tool of its own, e.g. `readStockData`), run the way `replayTool` runs a tool: the same doubles,
 * the same run context, loaded fresh. `call` gets the export and the context. Its answer is `result.data`; a reader
 * that throws is `crashed`, with its message as `result.error`.
 */
export async function replayRead<T>(
  module: string,
  exportName: string,
  call: (read: (...args: never[]) => Promise<T>, ctx: Record<string, unknown>) => Promise<T>,
  opts: ReplayOptions = {},
): Promise<{ result: { ok: true; data: T } | { ok: false; error: string }; crashed: boolean; db: ReturnType<typeof prismaDouble>; calls: ReturnType<typeof prismaDouble>["calls"]; sends: Replay["sends"] }> {
  const db = prismaDouble(opts.seed);
  const sends: Replay["sends"] = [];
  let result: { ok: true; data: T } | { ok: false; error: string } = { ok: false, error: "replay did not run" };
  await inCase(db, opts, sends, async () => {
    const mod = (await import(`@/lib/agent/tools/${module}`)) as Record<string, unknown>;
    const read = mod[exportName];
    if (typeof read !== "function") throw new Error(`[replay] lib/agent/tools/${module} has no export "${exportName}"`);
    const ctx = {
      runId: REPLAY_RUN_ID,
      userId: REPLAY_USER_ID,
      accountId: REPLAY_ACCOUNT_ID,
      analystId: REPLAY_ANALYST_ID,
      runMode: "MORNING_PLAN",
      runEnvironment: "PAPER" as const,
      groupId: (phase: string) => phase,
      ...opts.ctx,
    };
    try {
      result = { ok: true, data: await call(read as (...args: never[]) => Promise<T>, ctx) };
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
  return { result, crashed: !result.ok, db, calls: db.calls, sends };
}

/** What the runner's work-list check found (lib/agent/work-list-check.ts), run against the store. */
export interface WorkListReplay {
  /** The stocks still owed, by ticker. */
  owed: string[];
  /** Why the check couldn't run, or null. */
  failed: string | null;
  /** The ending's line when the run stopped now: null when nothing is owed. */
  missing: string | null;
  /** The message the runner would send when the model stops now. */
  message: string | null;
  db: PrismaDouble;
  calls: string[];
}

/**
 * Run the morning runner's work-list check (`checkWorkList`) against the
 * store, with the same doubled edges as `replayTool`. `ctx` takes the run's
 * id, analyst and scope (runId, analystId, userId, accountId, runEnvironment).
 */
export async function replayWorkList(opts: Omit<ReplayOptions, "args"> = {}): Promise<WorkListReplay> {
  const db = prismaDouble(opts.seed);
  const sends: Replay["sends"] = [];
  let out: Omit<WorkListReplay, "db" | "calls"> = { owed: [], failed: "replay did not run", missing: null, message: null };
  await inCase(db, opts, sends, async () => {
    const wl = (await import("@/lib/agent/work-list-check")) as typeof import("@/lib/agent/work-list-check");
    const ctx = {
      runId: REPLAY_RUN_ID,
      userId: REPLAY_USER_ID,
      accountId: REPLAY_ACCOUNT_ID,
      analystId: REPLAY_ANALYST_ID,
      runEnvironment: "PAPER" as const,
      ...opts.ctx,
    } as { runId: string; analystId: string; userId?: string; accountId?: string; runEnvironment?: "PAPER" | "LIVE"; maxOpenPositions?: number };
    const check = await wl.checkWorkList(ctx.runId, ctx.analystId, {
      userId: ctx.userId,
      accountId: ctx.accountId,
      runEnvironment: ctx.runEnvironment,
      maxOpenPositions: ctx.maxOpenPositions,
    } as never);
    out = {
      owed: check.owed.map((o) => o.ticker),
      failed: check.failed,
      missing: wl.workListMissing(check),
      message: check.owed.length > 0 ? wl.workListMessage(check.owed) : null,
    };
  });
  return { ...out, db, calls: db.calls };
}
