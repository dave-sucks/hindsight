/**
 * A watch that ends takes its buys with it (lib/proposals/watch-ends.ts), by its doors: a Stop watching
 * line that fires, the analyst's stop_watching, an analyst's pass, and your Remove on the watchlist.
 *
 * Before 2026-12-06 only a buy still waiting for approval went with the watch. An approved buy working
 * at the broker (a Day limit, #1283) kept working, and a fill after the watch ended left shares with
 * no thesis and no floor: the fill moves only a stock still watched onto Holding (armHeldLadderOnFill).
 *
 * Only the database, the broker and the sign-in are doubled. The database double has no rollback, so
 * `withRollback` gives its transactions one, as Postgres has.
 */
import { prismaDouble, replayTool, thesisRow, positionRow, agentConfigRow, accountRow, triggerSentences, REPLAY_USER_ID, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, type PrismaDouble, type Row } from "@/lib/replay";
import type { StoreSeed } from "@/lib/replay/prisma-double";
import type { Trigger } from "@/lib/agent/triggers/types";

const LINE = { id: "line-angx", action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: 4, settings: { close: true } }, rationale: "Below $4 the base has failed." } as Trigger;
const REASON = "The base broke on volume and the setup is over.";

/** ANGX on watch with an approved buy working at the broker, and an older buy card still waiting. */
function seed(over: { working?: Partial<Row> } = {}): StoreSeed {
  const watch = thesisRow({ id: "thesis_angx", ticker: "ANGX", status: "WATCHING", triggers: [LINE], analystId: REPLAY_ANALYST_ID });
  const working = positionRow({ id: "pos_working", symbol: "ANGX", status: "OPEN", quantity: 100, avgCost: 4.1 });
  const staged = positionRow({ id: "pos_staged", symbol: "ANGX", status: "PENDING_APPROVAL" });
  const order = (id: string, position: Row, status: string, alpacaOrderId: string | null) => ({
    id, positionId: position.id, position, userId: REPLAY_USER_ID, environment: "PAPER", symbol: "ANGX", side: "BUY", orderType: "LIMIT",
    quantity: 100, status, intent: "OPEN", thesisId: "thesis_angx", alpacaOrderId, idempotencyKey: `idem_${id}`, triggerIds: [], createdAt: new Date(), expiresAt: null,
    floor: 3.8, floorReason: "Below the base's low.", rationale: "The analyst's note on the buy.",
  });
  return {
    account: [accountRow({ autoStopOnBuy: false })],
    agentConfig: [agentConfigRow({ autoStopOnBuy: null, autoStopPct: null })],
    thesis: [watch],
    position: [working, staged],
    order: [{ ...order("order_working", working, "PENDING", "alp_working"), alpacaSubmittedAt: new Date(Date.now() - 3_600_000), ...over.working }, order("order_waiting", staged, "AWAITING_APPROVAL", null)],
    positionEvent: [],
    thesisUpdate: [],
  } as unknown as StoreSeed;
}

/** Postgres's rollback, which the double lacks: a transaction that throws leaves the store as it found it. */
function withRollback(db: PrismaDouble): PrismaDouble {
  const run = (db as unknown as { $transaction: (a: unknown) => Promise<unknown> }).$transaction;
  const store = db.store as Record<string, Row[]>;
  (db as unknown as { $transaction: unknown }).$transaction = async (arg: unknown) => {
    const saved = Object.fromEntries(Object.entries(store).map(([m, rows]) => [m, structuredClone(rows)]));
    try {
      return await run(arg);
    } catch (err) {
      for (const [m, rows] of Object.entries(saved)) store[m].splice(0, store[m].length, ...rows);
      throw err;
    }
  };
  return db;
}

/** What the broker says of the working order at each read after the cancel; `onCancel` runs as the cancel lands. */
type Broker = { reads: Array<Record<string, unknown> | "unreadable">; onCancel?: (db: PrismaDouble) => void };
function brokerDouble(b: Broker, cancels: string[], db?: PrismaDouble) {
  let read = 0;
  return {
    cancelOrder: async (id: string) => {
      cancels.push(id);
      if (db) b.onCancel?.(db);
    },
    getOrder: async () => {
      const r = b.reads[Math.min(read++, b.reads.length - 1)];
      if (r === "unreadable") throw new Error("Alpaca getOrder 503");
      return r;
    },
    getOrderByClientOrderId: async () => null,
    getLatestPrice: async () => null,
    getLatestPrices: async () => ({}),
    getSnapshots: async () => ({}),
    MARKET_DATA_FEED: "sip",
  };
}
const CANCELLED = { status: "canceled", filled_qty: "0" };
const CANCELLING = { status: "pending_cancel", filled_qty: "0" };
const FILLED = { status: "filled", filled_qty: "100", filled_avg_price: "4.05", filled_at: "2026-12-04T15:00:00Z" };
const PART_FILLED = { status: "canceled", filled_qty: "40", filled_avg_price: "4.05", filled_at: "2026-12-04T15:00:00Z" };

const rows = (store: StoreSeed, table: string) => ((store as Record<string, Row[]>)[table] ?? []) as Row[];
const rowOf = (store: StoreSeed, table: string, id: string) => rows(store, table).find((r) => r.id === id);

/** The Stop watching line fires on the close, through the trigger check's own call. */
async function lineFires(b: Broker, s: StoreSeed = seed()) {
  const db = withRollback(prismaDouble(s));
  const cancels: string[] = [];
  let out!: { retired: boolean; kept?: string };
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/alpaca", () => brokerDouble(b, cancels, db));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s" }) }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
    const { stopWatching } = await import("@/lib/agent/triggers/stop-watching");
    out = await stopWatching({ thesisId: "thesis_angx", trigger: LINE, priceAtTime: 3.9 });
  });
  return { out, cancels, db, store: db.store as StoreSeed };
}

describe("a Stop watching line that fires takes the watch's buys with it", () => {
  it("a buy working at the broker is cancelled there, the waiting card withdrawn, and the watch retires", async () => {
    const { out, cancels, store } = await lineFires({ reads: [CANCELLED] });
    expect(out).toEqual({ retired: true });
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "CANCELLED" });
    expect(rowOf(store, "position", "pos_working")).toMatchObject({ status: "CANCELLED", closeSource: "watch-ended" });
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "Stop watching if below $4 · only on the close" });
    expect(rowOf(store, "position", "pos_staged")).toMatchObject({ status: "CANCELLED" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("a cancel the broker still shows as cancelling is read again, and ends the watch once it lands", async () => {
    const { out, store } = await lineFires({ reads: [CANCELLING, CANCELLING, CANCELLED] });
    expect(out).toEqual({ retired: true });
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "CANCELLED" });
  });

  it("a buy that filled before the cancel landed keeps the watch, and the order sync then makes it a holding with its floor", async () => {
    const { out, db, store } = await lineFires({ reads: [FILLED] });
    expect(out.retired).toBe(false);
    expect(out.kept).toBe("ANGX's buy filled before it could be cancelled: the shares are bought, so ANGX is a holding, not a watch. The order sync records the fill within 5 minutes.");
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(store, "position", "pos_working")).toMatchObject({ status: "OPEN" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
    // The card waits on: the watch did not end.
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "AWAITING_APPROVAL" });

    // The order sync's next pass records the fill the one way fills are recorded.
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/alpaca", () => ({ getOrder: jest.fn(), getOrderByClientOrderId: jest.fn() }));
      jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => undefined }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn(async () => undefined) } }));
      const { __test__ } = await import("@/lib/inngest/functions/reconcile-orders");
      expect(await __test__.applyFill(rowOf(store, "order", "order_working") as never, 4.05, 100, new Date("2026-12-04T15:00:00Z"))).toBe(true);
    });
    const angx = rowOf(db.store as StoreSeed, "thesis", "thesis_angx")!;
    expect(angx).toMatchObject({ status: "HOLDING" });
    expect(triggerSentences(angx)).toContain("Sell if below $3.80");
  });

  it("a buy that part-filled before the cancel keeps the watch the same way: those shares are bought", async () => {
    const { out, store } = await lineFires({ reads: [PART_FILLED] });
    expect(out.kept).toMatch(/^ANGX's buy filled before it could be cancelled/);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("a cancel the broker can't confirm changes nothing: nothing is guessed", async () => {
    const { out, store } = await lineFires({ reads: ["unreadable"] });
    expect(out.retired).toBe(false);
    expect(out.kept).toMatch(/the cancel could not be confirmed, so the watch stays/);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("an order sent moments ago that the broker doesn't show yet is not taken as never sent: the watch stays", async () => {
    const { out, cancels, store } = await lineFires({ reads: [CANCELLED] }, seed({ working: { alpacaOrderId: null, alpacaSubmittedAt: new Date() } }));
    expect(out.kept).toMatch(/the cancel could not be confirmed, so the watch stays/);
    expect(cancels).toEqual([]);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
  });

  it("a buy placed with no card moments ago (no send stamp yet) counts from when it was made: the watch stays", async () => {
    const { out, store } = await lineFires({ reads: [CANCELLED] }, seed({ working: { alpacaOrderId: null, alpacaSubmittedAt: null, createdAt: new Date() } }));
    expect(out.kept).toMatch(/the cancel could not be confirmed, so the watch stays/);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
  });

  it("an order sent an hour ago that the broker never received is closed off, and the watch ends", async () => {
    const { out, store } = await lineFires({ reads: [CANCELLED] }, seed({ working: { alpacaOrderId: null } }));
    expect(out).toEqual({ retired: true });
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "CANCELLED" });
  });

  it("the waiting card approved while the working buy was being cancelled keeps the watch: the write rolls back", async () => {
    // The owner's approval lands as the cancel does: the card is sent, its position open.
    const approve = (db: PrismaDouble) => {
      const store = db.store as Record<string, Row[]>;
      const card = store.order.find((o) => o.id === "order_waiting")!;
      card.status = "PENDING";
      card.position = { ...(card.position as Row), status: "OPEN" };
      store.position.find((p) => p.id === "pos_staged")!.status = "OPEN";
    };
    const { out, store } = await lineFires({ reads: [CANCELLED], onCancel: approve });
    expect(out).toEqual({ retired: false, kept: "ANGX's buy was approved as the watch was ending, so the watch stays. Stop watching it again to cancel the buy." });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "PENDING" });
  });
});

describe("the analyst's stop_watching takes the watch's buys with it", () => {
  const stop = (b: Broker, opts: { store?: StoreSeed; ctx?: Record<string, unknown> } = {}) => {
    const cancels: string[] = [];
    return replayTool("stop-watching", "stopWatching", {
      seed: opts.store ?? seed(),
      args: { thesis_id: "thesis_angx", reason: REASON },
      ctx: opts.ctx,
      mocks: {
        "@/lib/alpaca": () => brokerDouble(b, cancels),
        "@/lib/actions/api-keys.actions": () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s" }) }),
      },
    }).then((r) => ({ ...r, cancels, store: r.db.store as StoreSeed }));
  };

  it("a working buy is cancelled at the broker, the waiting card withdrawn, and the watch retires", async () => {
    const r = await stop({ reads: [CANCELLED] });
    expect([r.crashed, r.refused]).toEqual([false, false]);
    expect(r.cancels).toEqual(["alp_working"]);
    expect(rowOf(r.store, "order", "order_working")).toMatchObject({ status: "CANCELLED" });
    expect(rowOf(r.store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "its analyst stopped watching the stock" });
    expect(rowOf(r.store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("a buy that filled first is refused in words, and the stock stays", async () => {
    const r = await stop({ reads: [FILLED] });
    expect(r.crashed).toBe(false);
    expect(r.result.summary).toMatch(/^ANGX's buy filled before it could be cancelled/);
    expect(r.cancels).toEqual(["alp_working"]);
    expect(rowOf(r.store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("another analyst's watch: refused by the save's own check, and nothing is cancelled at the broker", async () => {
    const r = await stop({ reads: [CANCELLED] }, { ctx: { analystId: "analyst_other" } });
    expect(r.cancels).toEqual([]);
    expect(rowOf(r.store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(r.store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("with nothing working, the watch retires and its waiting card is withdrawn, and nothing reaches the broker", async () => {
    const s = seed();
    const store = { ...s, order: rows(s, "order").filter((o) => o.id !== "order_working"), position: rows(s, "position").filter((p) => p.id !== "pos_working") } as StoreSeed;
    const r = await replayTool("stop-watching", "stopWatching", { seed: store, args: { thesis_id: "thesis_angx", reason: REASON } });
    expect([r.crashed, r.refused]).toEqual([false, false]);
    expect(r.sends).toEqual([]);
    expect(rowOf(r.db.store as StoreSeed, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
    expect(rowOf(r.db.store as StoreSeed, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "its analyst stopped watching the stock" });
  });

  it("a check-only call cancels nothing at the broker", async () => {
    const r = await stop({ reads: [CANCELLED] }, { ctx: { dryRun: true } });
    expect(r.cancels).toEqual([]);
  });
});

describe("your Remove on the watchlist takes the watch's buys with it", () => {
  async function remove(b: Broker, editor: boolean = true, byId?: string) {
    const db = withRollback(prismaDouble(seed()));
    const cancels: string[] = [];
    let out: unknown;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/alpaca", () => brokerDouble(b, cancels));
      jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s" }) }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
      jest.doMock("@/lib/auth/editor", () => ({
        editorOrWhy: async () => (editor ? { userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID } : { error: "View-only members can't do this." }),
      }));
      jest.doMock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
      jest.doMock("next/cache", () => ({ revalidatePath: () => {} }));
      const { removeWatchlistItem, stopWatchingThesis } = await import("@/lib/actions/watchlist.actions");
      out = await (byId ? stopWatchingThesis("thesis_angx", byId) : removeWatchlistItem(REPLAY_ANALYST_ID, "ANGX")).catch((e: Error) => ({ threw: e.message }));
    });
    return { out, cancels, store: db.store as StoreSeed };
  }

  it("the working buy is cancelled at the broker, the waiting card withdrawn, the watch retired", async () => {
    const { out, cancels, store } = await remove({ reads: [CANCELLED] });
    expect(out).toBeUndefined();
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "you stopped watching the stock" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("from the stock's sheet, by its thesis: your reason is saved on it and on its Activity line, marked yours (5.10-2)", async () => {
    const reason = "The deal with the distributor fell through, so the second half has no catalyst.";
    const { out, cancels, store } = await remove({ reads: [CANCELLED] }, true, reason);
    expect(out).toBeUndefined();
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED", closeReason: reason });
    const line = rows(store, "thesisUpdate").find((u) => u.thesisId === "thesis_angx" && u.type === "STATUS_CHANGED");
    expect(line).toMatchObject({ rationale: reason, fieldChanges: expect.objectContaining({ source: { from: null, to: "USER" }, retiredReason: { from: null, to: "DROPPED" } }) });
  });

  it("a buy that filled first comes back refused, and the stock stays", async () => {
    const { out, store } = await remove({ reads: [FILLED] });
    expect(out).toEqual({ refused: expect.stringMatching(/^ANGX's buy filled before it could be cancelled/) });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("a view-only member is refused, and nothing is cancelled or retired", async () => {
    const { out, cancels, store } = await remove({ reads: [CANCELLED] }, false);
    expect(out).toEqual({ refused: "View-only members can't do this." });
    expect(cancels).toEqual([]);
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });
});

describe("an analyst's pass on a stock it watches takes the watch's waiting buy with it", () => {
  const PASS_REASON = "The base broke on volume, the report showed margins shrinking, and nothing here fits the playbook any more.";
  const s = seed();
  const waitingOnly = { ...s, order: rows(s, "order").filter((o) => o.id !== "order_working"), position: rows(s, "position").filter((p) => p.id !== "pos_working") } as StoreSeed;

  it("the watch ends as Stopped watching on its own thesis, no new one, and its waiting card is withdrawn", async () => {
    const r = await replayTool("pass-on-stock", "passOnStock", {
      seed: waitingOnly,
      ctx: { runMode: "PRINCIPAL_CHAT", analystId: REPLAY_ANALYST_ID },
      args: { ticker: "ANGX", reason: PASS_REASON },
      quotes: { ANGX: 3.9 },
    });
    expect(r.crashed).toBe(false);
    const store = r.db.store as StoreSeed;
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED", closeReason: expect.stringContaining("The base broke") });
    // One thesis per premise (Dave, Dec 8): a pass on a watch ends that watch; no Passed row beside it.
    expect(rows(store, "thesis").filter((t) => (t as { ticker?: string }).ticker === "ANGX")).toHaveLength(1);
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "its analyst passed on the stock" });
    expect(rowOf(store, "position", "pos_staged")).toMatchObject({ status: "CANCELLED" });
  }, 30_000);

  it("with a buy working at the broker, the pass is refused as before (the position is open) and nothing is cancelled", async () => {
    const r = await replayTool("pass-on-stock", "passOnStock", {
      seed: seed(),
      ctx: { runMode: "PRINCIPAL_CHAT", analystId: REPLAY_ANALYST_ID },
      args: { ticker: "ANGX", reason: PASS_REASON },
      quotes: { ANGX: 3.9 },
    });
    expect(r.sends).toEqual([]);
    const store = r.db.store as StoreSeed;
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
  }, 30_000);
});
