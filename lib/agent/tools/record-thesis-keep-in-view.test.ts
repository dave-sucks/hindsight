/**
 * record-thesis-keep-in-view.test.ts — a PASS is terminal: it lands PASSED
 * with no triggers, whatever else the call carried.
 *
 * The "PASS with status WATCHING" mint that kept a name in view with no view
 * is gone (2026-12-03): nothing sent it (the Writer's save sends no status on
 * a PASS, pass_on_stock sends none), and record_thesis no longer takes a
 * status. A name kept in view with no view is a seed, which the app makes.
 */

const mockPositionFindFirst = jest.fn().mockResolvedValue(null);
const mockThesisCount = jest.fn().mockResolvedValue(0);
const mockThesisFindFirst = jest.fn().mockResolvedValue(null);
const mockThesisUpdateFindFirst = jest.fn().mockResolvedValue(null);
const mockThesisUpdateCreate = jest.fn().mockResolvedValue({ id: "tu_1" });
const mockAgentConfigFindFirst = jest.fn().mockResolvedValue({
  id: "analyst_1",
  enabled: true,
  archetype: "GROWTH",
});
const mockThesisCreate = jest.fn().mockResolvedValue({ id: "thesis_new_1" });
const mockThesisUpdate = jest.fn().mockResolvedValue({});

jest.mock("@/lib/prisma", () => ({
  prisma: {
    position: { findFirst: mockPositionFindFirst },
    thesis: {
      count: mockThesisCount,
      findFirst: mockThesisFindFirst,
      create: mockThesisCreate,
      update: mockThesisUpdate,
    },
    thesisUpdate: {
      findFirst: mockThesisUpdateFindFirst,
      create: mockThesisUpdateCreate,
    },
    agentConfig: { findFirst: mockAgentConfigFindFirst },
    $queryRaw: async () => [],
    $transaction: async (work: (tx: unknown) => unknown) => work(jest.requireMock("@/lib/prisma").prisma),
  },
}));

import { recordThesis } from "./record-thesis";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { Trigger } from "@/lib/agent/triggers/types";

function makeCtx(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    runId: "run_test_pass",
    userId: "user_1",
    accountId: "account_1",
    analystId: "analyst_1",
    groupId: (phase: string) => phase,
    ...overrides,
  };
}

const priceWake = (level: number): Record<string, unknown> => ({
  id: "wake-price",
  predicate: { watch: "price", is: "below", value: level },
  action: "REVIEW",
  rationale: "Interesting again on a pullback.",
});

function passArgs(overrides: Record<string, unknown> = {}) {
  return {
    ticker: "TOST",
    direction: "PASS",
    reasoning_summary: "Strong convergence in the low-attention cohort, but out of dispatch slots this run.",
    source_kind: "WEB_SEARCH",
    source_rationale: "Discovery batch, capacity overflow.",
    ...overrides,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function run(args: Record<string, unknown>): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tool = recordThesis(makeCtx()) as unknown as { execute: (a: any) => Promise<any> };
  return tool.execute(args);
}

function createdRow(): { direction: unknown; status: unknown; triggers: Trigger[] } {
  expect(mockThesisCreate).toHaveBeenCalled();
  return mockThesisCreate.mock.calls[0][0].data;
}

beforeEach(() => {
  mockThesisCreate.mockClear();
  mockThesisFindFirst.mockReset();
  mockThesisFindFirst.mockResolvedValue(null);
});

describe("record_thesis — a PASS is terminal", () => {
  it("a PASS with triggers is refused, and nothing is written", async () => {
    const result = await run(passArgs({ triggers: [priceWake(24)] }));
    expect(result.data.status).toBe("FAILED");
    expect(result.data.note).toContain("terminal at write");
    expect(result.data.note).not.toContain("status:");
    expect(mockThesisCreate).not.toHaveBeenCalled();
  });

  it("a PASS without triggers lands PASSED, with no direction and no triggers", async () => {
    const result = await run(passArgs());
    expect(result.ok).toBe(true);
    const row = createdRow();
    expect(row.status).toBe("PASSED");
    expect(row.direction).toBeNull();
    expect(row.triggers).toEqual([]);
  });

  it("a status sent with a PASS changes nothing: the save takes none", async () => {
    const result = await run(passArgs({ status: "WATCHING" }));
    expect(result.ok).toBe(true);
    expect(createdRow().status).toBe("PASSED");
  });
});
