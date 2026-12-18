jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn() }));
jest.mock("@/lib/agent/proposal-facts-load", () => ({ ORDER_WITH_ANALYST: { position: true }, proposalFactsOf: jest.fn(async () => []) }));

import { prisma } from "@/lib/prisma";
import { GROUP_LIMIT, getTrades, isPlaybook, playbookOf } from "./get-trades";

describe("get_trades' playbook filter", () => {
  it("reads a playbook by its name or id, and none for a stock never filed under one or filed under none fits", () => {
    expect(playbookOf("base breakout")).toEqual({ id: "BASE_BREAKOUT" });
    expect(playbookOf("None")).toEqual({ id: "NONE" });
    expect(isPlaybook("base_breakout", "BASE_BREAKOUT")).toBe(true);
    expect(isPlaybook(null, "BASE_BREAKOUT")).toBe(false);
    expect([null, undefined, "NONE", "BASE_BREAKOUT"].map((id) => isPlaybook(id, "NONE"))).toEqual([true, true, true, false]);
  });

  it("names the playbooks, and none, when it knows none by that name", () => {
    expect((playbookOf("Moonshots") as { summary: string }).summary).toMatch(/^No playbook is named Moonshots\. The playbooks: Base breakout, .*; or none\.$/);
  });
});

describe("get_trades is orders only (positions design, PR 4)", () => {
  const db = prisma as unknown as Record<string, unknown>;
  const findMany = jest.fn(async (_q: { where: Record<string, unknown> }) => []);
  beforeEach(() => {
    findMany.mockClear();
    db.order = { findMany, count: jest.fn(async () => 0) };
  });
  const run = (args: Record<string, unknown>) => {
    const t = getTrades({ runId: "r", userId: "u", accountId: "a", runEnvironment: "PAPER", groupId: (g: string) => g } as never) as unknown as { execute: (a: unknown, o: unknown) => Promise<unknown> };
    return t.execute(args, { toolCallId: "x", messages: [] });
  };

  it("reads one position's trades by its id, at every stage", async () => {
    await run({ position: "pos_1", stage: "all" });
    const where = findMany.mock.calls[0][0].where;
    expect(where.positionId).toBe("pos_1");
    expect(where.status).toBeUndefined();
  });

  it("has no CLOSED stage: the positions sold are get_positions'", async () => {
    const t = getTrades({ runId: "r", groupId: (g: string) => g } as never) as unknown as { inputSchema: { safeParse: (x: unknown) => { success: boolean } } };
    expect(t.inputSchema.safeParse({ stage: "CLOSED" }).success).toBe(false);
    expect(t.inputSchema.safeParse({ stage: "FILLED", position: "pos_1" }).success).toBe(true);
  });
});

describe("get_trades' totals (group)", () => {
  const db = prisma as unknown as Record<string, unknown>;
  const findMany = jest.fn(async (_q: { take?: number }) => []);
  beforeEach(() => {
    findMany.mockClear();
    db.order = { findMany, count: jest.fn(async () => 0) };
  });
  const tool = () => getTrades({ runId: "r", userId: "u", accountId: "a", runEnvironment: "PAPER", groupId: (g: string) => g } as never) as unknown as { execute: (a: unknown, o: unknown) => Promise<unknown>; inputSchema: { safeParse: (x: unknown) => { success: boolean } } };

  it("takes analyst, playbook or stage", () => {
    expect(["analyst", "playbook", "stage"].every((group) => tool().inputSchema.safeParse({ group }).success)).toBe(true);
    expect(tool().inputSchema.safeParse({ group: "ticker" }).success).toBe(false);
  });

  it("totals every trade in the dates, past the line limit", async () => {
    await tool().execute({ stage: "all", group: "analyst", limit: 10 }, { toolCallId: "x", messages: [] });
    expect(findMany.mock.calls[0][0].take).toBe(GROUP_LIMIT);
  });
});
