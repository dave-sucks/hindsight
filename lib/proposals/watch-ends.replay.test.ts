/**
 * A watch that ends takes its buys with it (lib/proposals/watch-ends.ts), by each of its three doors:
 * a Stop watching line that fires, the analyst's stop_watching, and your Remove on the watchlist.
 *
 * Before 2026-12-06 only a buy still waiting for approval went with the watch. An approved buy working
 * at the broker (a Day limit, #1283) kept working, and a fill after the watch ended left shares with
 * no thesis and no floor: the fill moves only a stock still watched onto Holding (armHeldLadderOnFill).
 *
 * Only the database, the broker and the sign-in are doubled.
 */
import { prismaDouble, replayTool, thesisRow, positionRow, REPLAY_USER_ID, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { StoreSeed } from "@/lib/replay/prisma-double";
import type { Trigger } from "@/lib/agent/triggers/types";

const LINE = { id: "line-angx", action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: 4, settings: { close: true } }, rationale: "Below $4 the base has failed." } as Trigger;

/** ANGX on watch with an approved buy working at the broker, and an older buy card still waiting. */
function seed(): StoreSeed {
  const watch = thesisRow({ id: "thesis_angx", ticker: "ANGX", status: "WATCHING", triggers: [LINE], researchRun: { agentConfigId: REPLAY_ANALYST_ID } });
  const working = positionRow({ id: "pos_working", symbol: "ANGX", status: "OPEN", quantity: 100, avgCost: 4.1 });
  const staged = positionRow({ id: "pos_staged", symbol: "ANGX", status: "PENDING_APPROVAL" });
  const order = (id: string, position: Row, status: string, alpacaOrderId: string | null) => ({
    id, positionId: position.id, position, userId: REPLAY_USER_ID, environment: "PAPER", symbol: "ANGX", side: "BUY", orderType: "LIMIT",
    quantity: 100, status, intent: "OPEN", thesisId: "thesis_angx", alpacaOrderId, idempotencyKey: `idem_${id}`, triggerIds: [], createdAt: new Date(), expiresAt: null,
  });
  return {
    thesis: [watch],
    position: [working, staged],
    order: [order("order_working", working, "PENDING", "alp_working"), order("order_waiting", staged, "AWAITING_APPROVAL", null)],
    positionEvent: [],
    thesisUpdate: [],
  } as unknown as StoreSeed;
}

/** What the broker says of the working order after the cancel request. */
type Broker = { afterCancel: Record<string, unknown> | "unreadable" };
function brokerDouble(b: Broker, cancels: string[]) {
  return {
    cancelOrder: async (id: string) => void cancels.push(id),
    getOrder: async () => {
      if (b.afterCancel === "unreadable") throw new Error("Alpaca getOrder 503");
      return b.afterCancel;
    },
    getOrderByClientOrderId: async () => null,
  };
}
const CANCELLED = { status: "canceled", filled_qty: "0" };
const FILLED = { status: "filled", filled_qty: "100", filled_avg_price: "4.05", filled_at: "2026-12-04T15:00:00Z" };

const rowOf = (store: StoreSeed, table: string, id: string) => ((store as Record<string, Row[]>)[table] ?? []).find((r) => r.id === id);

/** The Stop watching line fires on the close, through the trigger check's own call. */
async function lineFires(b: Broker) {
  const db = prismaDouble(seed());
  const cancels: string[] = [];
  let out!: { retired: boolean; kept?: string };
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/alpaca", () => brokerDouble(b, cancels));
    jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s" }) }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
    const { stopWatching } = await import("@/lib/agent/triggers/stop-watching");
    out = await stopWatching({ thesisId: "thesis_angx", trigger: LINE, priceAtTime: 3.9 });
  });
  return { out, cancels, store: db.store as StoreSeed };
}

describe("a Stop watching line that fires takes the watch's buys with it", () => {
  it("a buy working at the broker is cancelled there, the waiting card withdrawn, and the watch retires", async () => {
    const { out, cancels, store } = await lineFires({ afterCancel: CANCELLED });
    expect(out).toEqual({ retired: true });
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "CANCELLED" });
    expect(rowOf(store, "position", "pos_working")).toMatchObject({ status: "CANCELLED", closeSource: "watch-ended" });
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "Stop watching if below $4 · only on the close" });
    expect(rowOf(store, "position", "pos_staged")).toMatchObject({ status: "CANCELLED" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("a buy that filled before the cancel landed keeps the watch: the stock is a holding, and the order is left for the order sync to record", async () => {
    const { out, store } = await lineFires({ afterCancel: FILLED });
    expect(out.retired).toBe(false);
    expect(out.kept).toBe("ANGX's buy filled before it could be cancelled: the shares are bought, so ANGX is a holding, not a watch. The order sync records the fill within 5 minutes.");
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(store, "position", "pos_working")).toMatchObject({ status: "OPEN" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
    // The card waits on: the watch did not end.
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "AWAITING_APPROVAL" });
  });

  it("a cancel the broker can't confirm changes nothing: nothing is guessed", async () => {
    const { out, store } = await lineFires({ afterCancel: "unreadable" });
    expect(out.retired).toBe(false);
    expect(out.kept).toMatch(/the cancel could not be confirmed, so the watch stays/);
    expect(rowOf(store, "order", "order_working")).toMatchObject({ status: "PENDING" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });
});

describe("the analyst's stop_watching takes the watch's buys with it", () => {
  it("a buy that filled first is refused in words, and the stock stays", async () => {
    const cancels: string[] = [];
    const r = await replayTool("stop-watching", "stopWatching", {
      seed: seed(),
      args: { thesis_id: "thesis_angx", reason: "The base broke on volume and the setup is over." },
      mocks: { "@/lib/alpaca": () => brokerDouble({ afterCancel: FILLED }, cancels) },
    });
    expect(r.crashed).toBe(false);
    expect(r.result.summary).toMatch(/^ANGX's buy filled before it could be cancelled/);
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(r.db.store as StoreSeed, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });

  it("with nothing working, the watch retires and its waiting card is withdrawn", async () => {
    const s = seed();
    const store = { ...s, order: (s.order as Row[]).filter((o) => o.id !== "order_working"), position: (s.position as Row[]).filter((p) => p.id !== "pos_working") } as StoreSeed;
    const r = await replayTool("stop-watching", "stopWatching", { seed: store, args: { thesis_id: "thesis_angx", reason: "The base broke on volume and the setup is over." } });
    expect([r.crashed, r.refused]).toEqual([false, false]);
    expect(r.sends).toEqual([]);
    expect(rowOf(r.db.store as StoreSeed, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
    expect(rowOf(r.db.store as StoreSeed, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "its analyst stopped watching the stock" });
  });

  it("a check-only call cancels nothing at the broker", async () => {
    const cancels: string[] = [];
    await replayTool("stop-watching", "stopWatching", {
      seed: seed(),
      args: { thesis_id: "thesis_angx", reason: "The base broke on volume and the setup is over." },
      ctx: { dryRun: true },
      mocks: { "@/lib/alpaca": () => brokerDouble({ afterCancel: CANCELLED }, cancels) },
    });
    expect(cancels).toEqual([]);
  });
});

describe("your Remove on the watchlist takes the watch's buys with it", () => {
  async function remove(b: Broker) {
    const db = prismaDouble(seed());
    const cancels: string[] = [];
    let out: unknown;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/alpaca", () => brokerDouble(b, cancels));
      jest.doMock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => ({ keyId: "PKTEST", secretKey: "s" }) }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: () => ({}), send: jest.fn() } }));
      jest.doMock("@/lib/auth/editor", () => ({ requireEditor: async () => ({ userId: REPLAY_USER_ID, accountId: REPLAY_ACCOUNT_ID }) }));
      jest.doMock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
      jest.doMock("next/cache", () => ({ revalidatePath: () => {} }));
      const { removeWatchlistItem } = await import("@/lib/actions/watchlist.actions");
      out = await removeWatchlistItem(REPLAY_ANALYST_ID, "ANGX");
    });
    return { out, cancels, store: db.store as StoreSeed };
  }

  it("the working buy is cancelled at the broker, the waiting card withdrawn, the watch retired", async () => {
    const { out, cancels, store } = await remove({ afterCancel: CANCELLED });
    expect(out).toBeUndefined();
    expect(cancels).toEqual(["alp_working"]);
    expect(rowOf(store, "order", "order_waiting")).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "you removed the stock from the watchlist" });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "RETIRED", retiredReason: "DROPPED" });
  });

  it("a buy that filled first comes back refused, and the stock stays", async () => {
    const { out, store } = await remove({ afterCancel: FILLED });
    expect(out).toEqual({ refused: expect.stringMatching(/^ANGX's buy filled before it could be cancelled/) });
    expect(rowOf(store, "thesis", "thesis_angx")).toMatchObject({ status: "WATCHING" });
  });
});
