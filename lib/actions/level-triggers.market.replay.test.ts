/**
 * The account's market triggers, written through the account rules' write
 * path (Settings → Triggers): a number edited keeps the trigger and lets it
 * fire again, off removes it, on puts it back as it started, and what can't
 * be a market trigger is refused with the reason. The three triggers as every
 * account starts with them (2026-12-04), the fall having fired that morning.
 */
import { readFileSync } from "fs";
import { prismaDouble, accountRow, REPLAY_ACCOUNT_ID } from "@/lib/replay";
import { MARKET_TRIGGER_DEFAULTS, marketTriggerProblem } from "@/lib/agent/triggers/market-defaults";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { When } from "@/lib/agent/triggers/condition";

const CTX = { accountId: REPLAY_ACCOUNT_ID, actorUserId: "owner" };
const FIRED = "2026-12-04T15:05:00.000Z";

/** One write on an account holding the three, the fall fired; what was stored after, or the refusal. */
async function onAccount(write: (m: typeof import("@/lib/actions/level-triggers")) => Promise<unknown>) {
  const stored = MARKET_TRIGGER_DEFAULTS.map((t) => (t.id === "market-fall" ? { ...t, lastFiredAt: FIRED } : { ...t }));
  const db = prismaDouble({ account: [accountRow({ triggers: [], marketTriggers: stored })] });
  let refused: string | null = null;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    try {
      await write(await import("@/lib/actions/level-triggers"));
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
  });
  jest.dontMock("@/lib/prisma");
  const row = db.store.account[0] as unknown as { marketTriggers: Trigger[]; triggers: Trigger[] };
  return { refused, market: row.marketTriggers, rules: row.triggers };
}

describe("the account's market triggers, edited in Settings", () => {
  it("a new number keeps the trigger and its note, and it can fire again", async () => {
    const { refused, market } = await onAccount((m) => m.replaceLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, "market-fall", { action: "RUN_PORTFOLIO_MANAGER", predicate: { watch: "market", is: "below", value: 3 } }, CTX));
    expect(refused).toBeNull();
    const fall = market.find((t) => t.id === "market-fall")!;
    expect(fall.predicate).toEqual({ watch: "market", is: "below", value: 3 });
    expect(fall.rationale).toBe(MARKET_TRIGGER_DEFAULTS[0].rationale);
    expect(fall.lastFiredAt).toBeUndefined();
    expect(fall.source).toBe("PRINCIPAL");
    expect(market).toHaveLength(3);
  });

  it("off removes it; on puts it back as it started", async () => {
    const off = await onAccount((m) => m.deleteLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, "market-turn", CTX));
    expect(off.market.map((t) => t.id)).toEqual(["market-fall", "market-rise"]);
    const turn = MARKET_TRIGGER_DEFAULTS[2];
    const again = await onAccount(async (m) => {
      await m.deleteLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, "market-turn", CTX);
      await m.addLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, { action: turn.action, predicate: turn.predicate, rationale: turn.rationale }, CTX);
    });
    expect(again.refused).toBeNull();
    expect(again.market[2]).toMatchObject({ predicate: { watch: "market_turn", value: 8 }, action: "RUN_PORTFOLIO_MANAGER", rationale: turn.rationale });
    expect(again.market[2].fireMode).toBeUndefined();
  });

  it("a second S&P-down trigger, a number out of range, or a stock's condition is refused, and nothing is written", async () => {
    const twice = await onAccount((m) => m.addLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, { action: "RUN_PORTFOLIO_MANAGER", predicate: { watch: "market", is: "below", value: 4 } }, CTX));
    expect(twice.refused).toMatch(/already exists at this level/);
    const far = await onAccount((m) => m.replaceLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, "market-fall", { action: "RUN_PORTFOLIO_MANAGER", predicate: { watch: "market", is: "below", value: 50 } }, CTX));
    expect(far.refused).toBe("The S&P's move takes more than 0% and up to 20%; 50% isn't.");
    const stock = await onAccount((m) => m.addLevelTrigger("MARKET", REPLAY_ACCOUNT_ID, { action: "RUN_PORTFOLIO_MANAGER", predicate: { watch: "move", is: "below", value: 7, variable: "prev_close" } as When }, CTX));
    expect(stock.refused).toBe("A market trigger reads the S&P: its move on the day, or its turn up after a fall.");
    for (const r of [twice, far, stock]) expect(r.market).toHaveLength(3);
  });

  it("the account's rules on its stocks still refuse the market, and the market triggers stay where they are", async () => {
    const r = await onAccount((m) => m.addLevelTrigger("ACCOUNT", REPLAY_ACCOUNT_ID, { action: "REVIEW", predicate: { watch: "market", is: "below", value: 2 } }, CTX));
    expect(r.refused).toMatch(/the account's own trigger/);
    expect(r.rules).toEqual([]);
  });
});

describe("the three every account starts with", () => {
  it("are the database's starting value for the column, word for word", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const literal = /marketTriggers\s+Json\s+@default\("((?:[^"\\]|\\.)*)"\)/.exec(schema)![1];
    expect(JSON.parse(literal.replace(/\\"/g, '"'))).toEqual(MARKET_TRIGGER_DEFAULTS);
  });

  it("each reads the S&P and runs the Portfolio Manager", () => {
    for (const t of MARKET_TRIGGER_DEFAULTS) expect(marketTriggerProblem(t)).toBeNull();
    expect(marketTriggerProblem({ predicate: { watch: "market", is: "below", value: 2 }, action: "REVIEW" })).toBe("A market trigger runs the Portfolio Manager for the account.");
  });
});
