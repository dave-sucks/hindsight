/**
 * The one discovery run, for any discovery agent: it reads the owner's
 * settings for that agent in that account, refuses to start when it is Off,
 * and saves each pick with the run, the agent and the analyst. The database,
 * the analyst's fence and the tools are stood in for.
 */
const picks: unknown[] = [];
let setting: { agent: string; mode: string; sendsPerRun: number; analystIds: string[] } | null = null;
const asked: unknown[] = [];

jest.mock("@/lib/prisma", () => ({
  prisma: {
    agentConfig: { findFirst: async () => ({ id: "analyst_a" }) },
    discoveryAgentSetting: { findUnique: async (q: unknown) => (asked.push(q), setting) },
    discoveryPick: { create: async ({ data }: { data: unknown }) => void picks.push(data) },
  },
}));
jest.mock("@/lib/agent/analyst-scope", () => ({ analystScope: async () => ({}) }));
jest.mock("@/lib/agent/tools", () => ({
  createResearchTools: () => ({ dispatch_thesis_research: { execute: async () => ({ ok: true, data: { childRunId: "w_1" } }) } }),
}));

import type { ToolSet } from "ai";
import { discoveryArgs } from "./run";
import { EARNINGS_WINNERS as DISCOVERY } from "@/lib/agent/engine/agents/earnings-winners";

const TARGET = { userId: "user_1", accountId: "acct_1", environment: "PAPER" as const, analystId: "analyst_a" };
const send = (tools: ToolSet, ticker: string) =>
  (tools.dispatch_thesis_research as unknown as { execute: (i: unknown, o: unknown) => Promise<{ ok: boolean; summary?: string }> }).execute({ ticker, brief: "Beat and raised, drift fits." }, {});

beforeEach(() => {
  picks.length = 0;
  asked.length = 0;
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
