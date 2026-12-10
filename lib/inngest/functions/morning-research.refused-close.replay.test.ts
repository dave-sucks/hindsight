/**
 * A morning run that stops with a stock on its work list unanswered is sent one message naming it,
 * and fails if it stops again with the stock still owed (expert review 5.3-5).
 *
 * Secular Compounder, LIVE, 2026-10-30 (run cmvuxaux6001d08idqc7djj5q): the run reviewed five stocks
 * and recorded its summary, then its finish tool (complete_run, since deleted) refused twice: first two
 * stocks owed (FTNT, NOW), then FTNT alone. The model stopped there (the old 30-step cap). The run was
 * saved COMPLETE with no line saying it hadn't finished. In the 75 days to 2026-11-27 that is one of the
 * three morning runs saved COMPLETE without closing out (Oct 14, 19 and 30).
 *
 * The check now lives in the runner (lib/agent/work-list-check.ts): when the model stops on its own
 * with a stock owed, the runner sends it one message naming it and lets it go on; when it stops again,
 * the run ends, FAILED with the stock named if it is still owed. The job's own handler runs here, with
 * the database, Inngest, the clock, the model and the check's read of the book doubled; the message and
 * the ending's line are the real ones.
 */
import { prismaDouble, agentConfigRow, REPLAY_ACCOUNT_ID, REPLAY_USER_ID, type PrismaDouble, type Row } from "@/lib/replay";
import type { OwedStock, WorkListCheck } from "@/lib/agent/work-list-check";
import { MODES } from "@/lib/agent/modes";

const SECULAR = "cmmqxola3000004lbj7c11bfn";
const MORNING = new Date("2026-10-30T12:03:01Z");
const MAX = MODES["research-run"].maxSteps;

const owes = (...tickers: string[]): WorkListCheck => ({
  owed: tickers.map((t): OwedStock => ({ id: `thesis_${t}`, ticker: t, status: "WATCHING", why: "review" })),
  failed: null,
});
/** A step the model took: one note written. */
const step = () => ({ toolCalls: [{ toolName: "write_note", input: {} }], toolResults: [{ toolName: "write_note", output: { ok: true, ui: "tool-ui", summary: "Saved", data: {} } }] });

/** The run's own work, written the way its tools write it: notes on five stocks, a summary, its decisions. */
async function theRunsWork(db: PrismaDouble, runId: string) {
  const make = (m: string, data: Row) => (db as unknown as Record<string, { create: (a: unknown) => Promise<unknown> }>)[m].create({ data });
  for (const ticker of ["CEG", "GEV", "NOW", "VRT"]) {
    await make("thesisUpdate", { thesisId: `thesis_${ticker}`, type: "REVIEWED", summary: "Reviewed", rationale: "The run's note.", runId, timestamp: new Date() });
  }
  await make("runEvent", { runId, type: "run_summary", title: "Run Summary — WATCH", message: null, payload: {} });
  await make("tradeDecision", { runId, ticker: "CEG", decision: "HOLD" });
}

type Call = { call: string; messages?: Array<{ role: string; content: unknown }>; prompt?: string; cap: number };

/**
 * One manual morning run of the Secular Compounder. `checks` is what the work-list check finds each
 * time it looks (the last repeats); `turns` is how many steps each of the model's turns takes.
 */
async function morning(checks: WorkListCheck[], turns: number[] = [12, 3]) {
  const db = prismaDouble({
    agentConfig: [agentConfigRow({ id: SECULAR, name: "Secular Compounder", userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, tradingEnvironment: "LIVE", maxOpenPositions: 10 })],
  });
  const calls: Call[] = [];
  let looked = 0;
  jest.useFakeTimers({ now: MORNING, doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  try {
    await jest.isolateModulesAsync(async () => {
      let handler: ((ctx: unknown) => Promise<unknown>) | undefined;
      let caps: number[] = [];
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, _t: unknown, fn: typeof handler) => ((handler = fn), {}), send: async () => undefined } }));
      jest.doMock("ai", () => ({
        generateText: jest.fn(async (opts: { model: { call: string }; prompt?: string; messages?: Call["messages"] }) => {
          const n = calls.length;
          calls.push({ call: opts.model.call, prompt: opts.prompt, messages: opts.messages, cap: caps[caps.length - 1] });
          if (n === 0) {
            const run = (db.store.researchRun as Row[]).find((r) => r.status === "RUNNING")!;
            await theRunsWork(db, String(run.id));
          }
          const steps = Array.from({ length: turns[n] ?? 1 }, step);
          return { text: "", steps, response: { messages: [{ role: "assistant", content: [{ type: "text", text: `turn ${n + 1}` }] }] } };
        }),
        stepCountIs: (n: number) => ((caps = [...caps, n]), () => false),
      }));
      jest.doMock("@/lib/agent/work-list-check", () => {
        const real = jest.requireActual("@/lib/agent/work-list-check") as typeof import("@/lib/agent/work-list-check");
        return { ...real, checkWorkList: async () => checks[Math.min(looked++, checks.length - 1)] };
      });
      jest.doMock("@/lib/agent/model", () => ({ toolsByName: (_m: string, names: readonly string[], set: Record<string, unknown>) => Object.fromEntries(names.filter((n) => set[n] != null).map((n) => [n, set[n]])), toolsForModel: (_m: string, _a: unknown, t: unknown) => t, modelFor: (_m: string, o: { call: string }) => ({ call: o.call }) }));
      jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
      jest.doMock("@/lib/agent/run-input", () => ({ buildRunInput: async () => ({}) }));
      jest.doMock("@/lib/agent/system-prompt", () => ({ morningRunRequest: async () => ({ instructions: "STAND-IN", message: "START", parts: [], agent: "morning_run" }) }));
      jest.doMock("@/lib/agent/context/the-book", () => ({ bookOnScreen: async () => null }));
      jest.doMock("@/lib/agent/book-card", () => ({ saveShown: async () => undefined }));
      jest.doMock("@/lib/agent/engine/engine", () => ({ openingOf: () => "STAND-IN" }));
      jest.doMock("@/lib/agent/run-thread", () => ({ saveRunThread: async () => undefined }));
      jest.doMock("@/lib/agent/tools", () => ({ createResearchTools: () => ({}) }));
      jest.doMock("@/lib/agent/triggers/seed-account", () => ({ seedAccountTriggers: async () => false }));
      jest.doMock("@/lib/agent/watchlist-symbols", () => ({ getWatchlistSymbols: async () => [] }));
      await import("@/lib/inngest/functions/morning-research");
      await handler!({
        event: { name: "app/research.run.manual", data: { accountId: REPLAY_ACCOUNT_ID, agentConfigId: SECULAR } },
        step: { run: async (_id: string, fn: () => Promise<unknown>) => JSON.parse(JSON.stringify((await fn()) ?? null)) },
      });
    });
  } finally {
    jest.useRealTimers();
  }
  // The run is the job's one row (its mode is the schema's default, which the double leaves unset).
  const run = (db.store.researchRun as Row[])[0];
  const failedLines = ((db.store.runEvent ?? []) as Row[]).filter((e) => e.type === "run_failed");
  return { run, failedLines, calls, looked };
}

describe("Secular Compounder 2026-10-30: the model stopped with FTNT owed", () => {
  it("the runner sends it exactly one message naming FTNT, after everything the first turn said, with the steps it has left", async () => {
    const { calls } = await morning([owes("FTNT"), owes()]);
    expect(calls.map((c) => c.call)).toEqual(["Main", "Work list"]);
    expect(calls[0].prompt).toBe("START");
    expect(calls[0].cap).toBe(MAX);

    const said = calls[1].messages!;
    // The kickoff, the first turn's messages, then the one message.
    expect(said[0]).toEqual({ role: "user", content: "START" });
    expect(said[1]).toMatchObject({ role: "assistant" });
    const last = said[said.length - 1];
    expect(last.role).toBe("user");
    expect(JSON.stringify(last.content)).toContain("FTNT (review)");
    expect(said).toHaveLength(3);
    // The second turn runs on what the first left of the cap.
    expect(calls[1].cap).toBe(MAX - 12);
  });

  it("still owed after the second turn: the run is FAILED, its line naming FTNT, and no third message", async () => {
    const { run, failedLines, calls } = await morning([owes("FTNT", "NOW"), owes("FTNT")]);
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].messages!.at(-1)!.content)).toMatch(/FTNT.*NOW/);
    expect(run.status).toBe("FAILED");
    // How it ended, on its own row and as one line in its log (endRun, lib/agent/run-end.ts).
    expect(run).toMatchObject({ endReason: "missing_output" });
    expect(String(run.endNote)).toBe("It ended with 1 stock on its work list unanswered: FTNT (review).");
    expect(failedLines).toHaveLength(1);
    expect(failedLines[0]).toMatchObject({ title: "Ended without its output" });
    expect(String(failedLines[0].message)).toContain("FTNT");
  });

  it("answered after the message: the run is COMPLETE and says nothing more", async () => {
    const { run, failedLines, calls } = await morning([owes("FTNT"), owes()]);
    expect(calls).toHaveLength(2);
    expect(run.status).toBe("COMPLETE");
    expect(failedLines).toHaveLength(0);
  });
});

describe("the work-list check, other endings", () => {
  it("nothing owed when the model stops: one turn, no message, COMPLETE", async () => {
    const { run, failedLines, calls, looked } = await morning([owes()]);
    expect(calls.map((c) => c.call)).toEqual(["Main"]);
    expect(looked).toBe(1);
    expect(run.status).toBe("COMPLETE");
    expect(failedLines).toHaveLength(0);
  });

  it("the step cap stopped the loop with a stock owed: no turn left to give, FAILED at the step limit naming it", async () => {
    const { run, calls } = await morning([owes("FTNT")], [MAX]);
    expect(calls).toHaveLength(1);
    expect(run.status).toBe("FAILED");
    expect(run).toMatchObject({ endReason: "step_limit" });
    expect(String(run.endNote)).toContain("FTNT");
  });

  it("a check that could not run fails the run, saying so", async () => {
    const { run, calls } = await morning([{ owed: [], failed: "the activity read failed, so the work list could not be checked" }]);
    expect(calls).toHaveLength(1);
    expect(run.status).toBe("FAILED");
    expect(String(run.endNote)).toBe("Its work-list check did not run: the activity read failed, so the work list could not be checked");
  });
});
