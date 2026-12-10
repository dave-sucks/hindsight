/**
 * A daily run dispatches the writer for its own analyst. The Secular
 * Compounder's 2026-10-15 morning run sent analyst_id "secular-compounder", a
 * slug it made up; the tool looked that id up, found nothing and refused, so
 * ETN's write-up never ran. Every run may now name an analyst, by its name, to
 * hand a stock to another analyst (hub row 1.16-8): "secular-compounder" is
 * the run's own analyst's name, so ETN goes there; a name no analyst has is
 * refused with the analysts that are on, never guessed.
 */
import fx from "@/lib/agent/__fixtures__/dispatch-etn-2026-10-15.json";
import { replayTool, agentConfigRow, thesisRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";

const run = { id: fx.run.id, accountId: REPLAY_ACCOUNT_ID, status: "RUNNING", mode: fx.run.mode, agentConfigId: fx.run.analystId, parameters: {}, startedAt: new Date(fx.run.startedAt), completedAt: null };
const noEdgar = { "@/lib/market-data/sec-filings": () => ({ fetchBookFilings: async () => ({ byTicker: new Map() }) }) };

it("ETN 10-15: the call, in today's fields, sends ETN for the run's analyst, its slug read as the analyst's name, and refreshes the thesis it finds by the stock", async () => {
  expect(fx.call.analyst_id).toBe("secular-compounder");
  const { refused, result, db } = await replayTool("dispatch-thesis-research", "dispatchThesisResearch", {
    seed: {
      agentConfig: [agentConfigRow({ id: fx.run.analystId, name: "Secular Compounder" })],
      researchRun: [run],
      // ETN's watch, the thesis the 10-15 call named by its id.
      thesis: [thesisRow({ id: fx.call.existing_thesis_id, ticker: "ETN", status: "WATCHING", analystId: fx.run.analystId })],
    },
    // Its reason is the brief; the slug is the analyst's name with a hyphen.
    args: { ticker: fx.call.ticker, analyst_id: fx.call.analyst_id, brief: fx.call.reason },
    ctx: { runId: fx.run.id, analystId: fx.run.analystId, runMode: fx.run.mode, runEnvironment: "LIVE" },
    mocks: noEdgar,
  });
  expect(refused).toBe(false);
  expect(result.summary).toMatch(/^Dispatched thesis-writer for \$ETN \(refresh\)/);
  const writer = db.store.researchRun.find((r) => r.mode === "THESIS_WRITER");
  expect(writer).toMatchObject({ agentConfigId: fx.run.analystId, parentRunId: fx.run.id });
  expect(writer!.parameters).toMatchObject({ existingThesisId: fx.call.existing_thesis_id });
});

it("a name no analyst in the book has is refused with the analysts that are on, and no Writer starts", async () => {
  const { refused, result, db } = await replayTool("dispatch-thesis-research", "dispatchThesisResearch", {
    seed: {
      agentConfig: [agentConfigRow({ id: fx.run.analystId, name: "Secular Compounder", tradingEnvironment: "LIVE" }), agentConfigRow({ id: "pead", name: "PEAD Specialist", tradingEnvironment: "LIVE" })],
      researchRun: [run],
      thesis: [thesisRow({ id: fx.call.existing_thesis_id, ticker: "ETN", status: "WATCHING", analystId: fx.run.analystId })],
    },
    args: { ticker: "ETN", analyst_id: "tech-leaders", brief: fx.call.reason },
    ctx: { runId: fx.run.id, analystId: fx.run.analystId, runMode: fx.run.mode, runEnvironment: "LIVE" },
    mocks: noEdgar,
  });
  expect(refused).toBe(true);
  expect(result.summary).toBe('Dispatch refused for $ETN: No analyst named "tech-leaders" trades this book. The analysts that are on: Secular Compounder, PEAD Specialist. Leave analyst_id out to send it for this analyst.');
  expect(db.store.researchRun.filter((r) => r.mode === "THESIS_WRITER")).toHaveLength(0);
});

it("the field is offered to every run that sees a stock: required on the chat with no analyst pinned, optional on the rest; a discovery run sends for its one analyst", async () => {
  let tool: (ctx: never) => { inputSchema: unknown } = () => ({ inputSchema: null });
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { send: jest.fn() } }));
    tool = (await import("@/lib/agent/tools/dispatch-thesis-research")).dispatchThesisResearch as never;
  });
  const fields = (ctx: Record<string, unknown>) =>
    Object.keys((tool({ runId: "r", userId: "u", accountId: "a", groupId: (g: string) => g, ...ctx } as never).inputSchema as { shape: object }).shape);
  expect(fields({ runMode: "PRINCIPAL_CHAT" })).toContain("analyst_id");
  for (const ctx of [{ runMode: "PRINCIPAL_CHAT", analystId: "an" }, { runMode: "MORNING_PLAN", analystId: "an" }, { runMode: "INTRADAY_TACTICAL", analystId: "an" }]) {
    expect(fields(ctx)).toContain("analyst_id");
  }
  expect(fields({ runMode: "DISCOVERY", analystId: "an" })).not.toContain("analyst_id");
});
