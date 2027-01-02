/**
 * The one discovery run, for any discovery agent: it reads the owner's
 * settings for that agent in that account, refuses to start when it is Off,
 * saves each pick with the run, the agent and the analyst, and, once the run
 * is done, the stocks it looked at and didn't send, and the sends that were
 * refused. The database,
 * the analyst's fence and the tools are stood in for.
 */
const picks: unknown[] = [];
let setting: { agent: string; mode: string; sendsPerRun: number; analystIds: string[] } | null = null;
const asked: unknown[] = [];
let saveFails = false;

jest.mock("@/lib/prisma", () => ({
  prisma: {
    agentConfig: { findFirst: async () => ({ id: "analyst_a" }) },
    discoveryAgentSetting: { findUnique: async (q: unknown) => (asked.push(q), setting) },
    discoveryPick: {
      create: async ({ data }: { data: unknown }) => void picks.push(data),
      createMany: async ({ data }: { data: unknown[] }) => {
        if (saveFails) throw new Error("the database is away");
        picks.push(...data);
      },
    },
    stockInfo: { findMany: async () => [{ ticker: "MITK", companyName: "Mitek Systems Inc" }] },
    // The account watches HELD.
    thesis: { findMany: async (q: { where: { ticker: { in: string[] } } }) => q.where.ticker.in.filter((t) => t === "HELD").map((ticker) => ({ ticker })) },
  },
}));
jest.mock("@/lib/agent/analyst-scope", () => ({ analystScope: async () => ({}) }));
jest.mock("@/lib/agent/tools", () => ({
  createResearchTools: () => ({ dispatch_thesis_research: { execute: async () => ({ ok: true, data: { childRunId: "w_1" } }) } }),
}));

import type { ToolSet } from "ai";
import type { AgentRun } from "@/lib/agent/engine/run";
import { discoveryArgs, discoveryRun } from "./run";
import { EARNINGS_WINNERS as DISCOVERY } from "@/lib/agent/engine/agents/earnings-winners";

const TARGET = { userId: "user_1", accountId: "acct_1", environment: "PAPER" as const, analystId: "analyst_a" };
const send = (tools: ToolSet, ticker: string) =>
  (tools.dispatch_thesis_research as unknown as { execute: (i: unknown, o: unknown) => Promise<{ ok: boolean; summary?: string }> }).execute({ ticker, brief: "Beat and raised, drift fits." }, {});

beforeEach(() => {
  picks.length = 0;
  asked.length = 0;
  saveFails = false;
});

it("starts nothing when the owner has it Off, or has saved nothing for it", async () => {
  setting = null;
  await expect(discoveryArgs(DISCOVERY, TARGET, "run_1")).rejects.toThrow("Earnings winners is Off (its sheet on the Agents page).");
  setting = { agent: "discovery_earnings_winners", mode: "OFF", sendsPerRun: 3, analystIds: ["analyst_a"] };
  await expect(discoveryArgs(DISCOVERY, TARGET, "run_1")).rejects.toThrow("Earnings winners is Off");
  expect(asked).toEqual([{ where: { accountId_agent: { accountId: "acct_1", agent: "discovery_earnings_winners" } }, select: expect.any(Object) }, expect.anything()]);
});

it("on Trial, saves each pick with the run, the agent and the analyst, and sends nothing", async () => {
  setting = { agent: "discovery_earnings_winners", mode: "TRIAL", sendsPerRun: 1, analystIds: ["analyst_a"] };
  const args = await discoveryArgs(DISCOVERY, TARGET, "run_1");
  const tools = args.wrapTools!(args.toolset);
  expect((await send(tools, "zs")).summary).toContain("Trial pick");
  expect((await send(tools, "crwd")).ok).toBe(false);
  expect(picks).toEqual([{ accountId: "acct_1", runId: "run_1", agent: "discovery_earnings_winners", analystId: "analyst_a", ticker: "ZS", brief: "Beat and raised, drift fits.", mode: "TRIAL", writerRunId: null }]);
});

it("On, sends and saves each pick with its Writer's run", async () => {
  setting = { agent: "discovery_earnings_winners", mode: "ON", sendsPerRun: 3, analystIds: ["analyst_a"] };
  const args = await discoveryArgs(DISCOVERY, TARGET, "run_1");
  await send(args.wrapTools!(args.toolset), "zs");
  expect(picks).toEqual([expect.objectContaining({ ticker: "ZS", mode: "ON", writerRunId: "w_1" })]);
});

it("a hand run goes on Trial whatever the setting", async () => {
  setting = null;
  const args = await discoveryArgs(DISCOVERY, TARGET, "run_1", { mode: "TRIAL" });
  await send(args.wrapTools!(args.toolset), "zs");
  expect(picks).toEqual([expect.objectContaining({ ticker: "ZS", mode: "TRIAL" })]);
});

describe("the stocks it looked at and didn't send, saved when the run ends", () => {
  const done = (over: Partial<AgentRun> = {}) =>
    ({
      text: "Sent $ZS. I passed on $MITK: the market barely rewarded the beat.",
      finishReason: "stop",
      steps: [],
      toolCalls: [
        { tool: "get_stocks", input: { tickers: ["ZS", "MITK", "HELD"] } },
        { tool: "dispatch_thesis_research", input: { ticker: "ZS", brief: "Beat and raised." } },
      ],
      ...over,
    }) as unknown as AgentRun;

  it("saves each as a row of the run, with its words, and leaves out the sent and the already covered", async () => {
    setting = { agent: "discovery_earnings_winners", mode: "ON", sendsPerRun: 3, analystIds: ["analyst_a"] };
    await discoveryRun(DISCOVERY).keep!("run_1", done(), TARGET);
    expect(picks).toEqual([
      { accountId: "acct_1", runId: "run_1", agent: "discovery_earnings_winners", analystId: "analyst_a", ticker: "MITK", mode: "ON", brief: "I passed on $MITK: the market barely rewarded the beat.", turnedDown: true },
    ]);
  });

  it("reads each stock's saved company name, for a write-up that uses it", async () => {
    setting = { agent: "discovery_earnings_winners", mode: "ON", sendsPerRun: 3, analystIds: ["analyst_a"] };
    await discoveryRun(DISCOVERY).keep!("run_1", done({ text: "I passed on Mitek: the market barely rewarded the beat." }), TARGET);
    expect(picks).toEqual([expect.objectContaining({ ticker: "MITK", brief: "I passed on Mitek: the market barely rewarded the beat." })]);
  });

  it("saves none from a run that was cut short", async () => {
    await discoveryRun(DISCOVERY).keep!("run_1", done({ error: "timed out" }), TARGET);
    await discoveryRun(DISCOVERY).keep!("run_1", done({ finishReason: "tool-calls" }), TARGET);
    expect(picks).toEqual([]);
  });

  it("saves a refused send once as turned down, in the refusal's words, though the run was cut short and we watch it", async () => {
    setting = { agent: "discovery_earnings_winners", mode: "ON", sendsPerRun: 1, analystIds: ["analyst_a"] };
    const error = "You have sent your 1 stock for this run (ZS). Name the rest in your write-up.";
    const result = (ticker: string, output: unknown) => ({ toolCallId: ticker, toolName: "dispatch_thesis_research", input: { ticker, brief: "…" }, output });
    const steps = [{ toolResults: [result("ZS", { ok: true, data: { childRunId: "w_1" } }), result("HELD", { ok: false, error }), result("HELD", { ok: false, error })] }];
    await discoveryRun(DISCOVERY).keep!("run_1", done({ steps, finishReason: "tool-calls" } as Partial<AgentRun>), TARGET);
    expect(picks).toEqual([{ accountId: "acct_1", runId: "run_1", agent: "discovery_earnings_winners", analystId: "analyst_a", ticker: "HELD", mode: "ON", brief: error, turnedDown: true }]);
  });

  it("a save that fails is logged and doesn't fail the run", async () => {
    saveFails = true;
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(discoveryRun(DISCOVERY, { mode: "TRIAL" }).keep!("run_1", done(), TARGET)).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
