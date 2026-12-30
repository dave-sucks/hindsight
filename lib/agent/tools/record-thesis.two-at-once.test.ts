/**
 * Two saves on one stock that land together: an analyst has one live thesis on a stock, so the second finds the
 * first's. The real record_thesis on an in-memory database whose advisory lock works as Postgres's does: a second
 * transaction waits for it until the first one ends.
 */
import { prismaDouble, thesisRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, REPLAY_USER_ID, type PrismaDouble, type Row } from "@/lib/replay";

let mockDb: PrismaDouble;
jest.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: (_t, model: string) => (mockDb as unknown as Record<string, unknown>)[model] }) }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: async () => {} } }));
jest.mock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: async () => null }));

import { recordThesis } from "./record-thesis";
import type { ToolContext } from "@/lib/agent/tool-context";

type Find = (a: { where?: { status?: unknown } }) => Promise<Row | null>;
const theses = () => mockDb.store.thesis;
const live = () => theses().filter((t) => ["WATCHING", "HOLDING", "PROMOTED"].includes(String(t.status)));

/** Runs once each save has looked and before either is told what it found. */
let afterTheLook: () => Promise<void>;

beforeEach(() => {
  mockDb = prismaDouble({});
  afterTheLook = async () => {};
  const db = mockDb as unknown as Record<string, Record<string, unknown>> & { $transaction: unknown };
  const create = db.thesis.create as (a: { data: Row }) => Promise<unknown>;
  // The double joins nothing: a new thesis gets its run's analyst, as the database would read it.
  db.thesis.create = (a: { data: Row }) => create({ ...a, data: { ...a.data, researchRun: { agentConfigId: REPLAY_ANALYST_ID } } });
  const find = db.thesis.findFirst as Find;
  db.thesis.findFirst = (async (a) => {
    const hit = await find(a);
    if (typeof a.where?.status === "object") await afterTheLook();
    return hit;
  }) satisfies Find;

  const locks = new Map<string, Promise<void>>();
  db.$transaction = async (work: (tx: unknown) => Promise<unknown>) => {
    const held: Array<() => void> = [];
    const $queryRaw = async (sql: TemplateStringsArray, key: string) => {
      if (!sql.join("").includes("pg_advisory_xact_lock")) return [];
      const before = locks.get(key);
      locks.set(key, new Promise((done) => held.push(done)));
      await before;
      return [{ locked: 1 }];
    };
    try {
      return await work({ ...db, thesis: { ...db.thesis, findFirst: find }, $queryRaw });
    } finally {
      held.forEach((release) => release());
    }
  };
  for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => {});
  jest.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
});
afterEach(() => jest.restoreAllMocks());

/** Holds each save after its look until this many have looked, so none has written when they do. */
const allLookFirst = (saves: number) => {
  let release = () => {};
  const everyone = new Promise<void>((done) => (release = done));
  let looked = 0;
  afterTheLook = () => {
    if (++looked >= saves) release();
    return everyone;
  };
};

const save = async (over: Record<string, unknown> = {}, runId = "run_a") => {
  const ctx = { runId, userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID, analystId: REPLAY_ANALYST_ID, runMode: "THESIS_WRITER", groupId: (phase: string) => phase } as unknown as ToolContext;
  const tool = recordThesis(ctx) as unknown as { execute: (a: unknown, o: unknown) => Promise<{ data: Record<string, unknown> }> };
  const args = {
    ticker: "ACME", direction: "LONG", current_price: 41, reasoning_summary: "Orders grew for three quarters, so I would own it.",
    core_belief: "Grid operators have to buy its switchgear to connect new data centers.",
    kpis: ["Orders: on track at 20% growth, broken under 5%", "Service margin: on track over 30%, broken under 25%"],
    conviction: "MEDIUM", conviction_rationale: "Three quarters of orders back it.", source_kind: "WEB_SEARCH", source_rationale: "Found in the research.",
    ...over,
  };
  return (await tool.execute(args, { toolCallId: "t", messages: [] })).data;
};

it("two of the same view at once: one thesis, and the second is sent to it", async () => {
  allLookFirst(2);
  const said = await Promise.all([save({}, "run_a"), save({}, "run_b")]);
  expect(theses()).toHaveLength(1);
  const [saved, sent] = said[0].thesis_id ? said : [said[1], said[0]];
  expect(saved.thesis_id).toBe(theses()[0].id);
  expect(sent).toMatchObject({ thesis_id: null, status: "USE_UPDATE_THESIS", existing_thesis_id: theses()[0].id });
  expect(sent.note).toContain("so this one was not saved");
});

it("two at once as new research on a stock we passed on: one live thesis, linked to the pass", async () => {
  theses().push(thesisRow({ id: "old", ticker: "ACME", status: "PASSED", direction: null }));
  await Promise.all([save({ parent_thesis_id: "old" }, "run_a"), save({ parent_thesis_id: "old" }, "run_b")]);
  expect(live()).toEqual([expect.objectContaining({ parentThesisId: "old" })]);
});

it("a long and a short at once: the second replaces the first, as one sent after it does", async () => {
  allLookFirst(2);
  await Promise.all([save({}, "run_a"), save({ direction: "SHORT" }, "run_b")]);
  expect(theses()).toHaveLength(2);
  const [now] = live();
  expect(live()).toHaveLength(1);
  const first = theses().find((t) => t.id !== now.id)!;
  expect(first).toMatchObject({ status: "RETIRED", retiredReason: "REPLACED" });
  expect(now.parentThesisId).toBe(first.id);
});

it("a pass, when a thesis lands after it looked: no pass beside a live watch", async () => {
  afterTheLook = async () => {
    if (!theses().length) theses().push(thesisRow({ id: "t1", ticker: "ACME" }));
  };
  expect(await save({ direction: "PASS" })).toMatchObject({ thesis_id: null, existing_thesis_id: "t1" });
  expect(theses().map((t) => t.status)).toEqual(["WATCHING"]);
});

it("two stocks at once are two theses", async () => {
  allLookFirst(2);
  await Promise.all([save({}, "run_a"), save({ ticker: "BETA" }, "run_b")]);
  expect(live().map((t) => t.ticker).sort()).toEqual(["ACME", "BETA"]);
});
