/**
 * declined-sale.replay.test.ts — the five acceptance cases for DAV-315,
 * built from IOT's real rows and run through the tools' real entry points.
 *
 * The production story these replay (2026-09-16 → 09-25): IOT bought at
 * $39.83, floor set to $41.40 by the principal, the floor broke on 09-16
 * and the sale was declined with a note naming the level he wanted. The
 * same ask came back four more times, three expired, and it sold on 09-25
 * at $39.32 — 5.0% below the first ask. The one run in between added two
 * unrelated triggers.
 *
 * Every case asserts through `execute`, never a helper: the rule this ships
 * is only worth anything if the tools reach it.
 */
import {
  replayTool,
  thesisRow,
  positionRow,
  openingOrderRow,
  REPLAY_ANALYST_ID,
  REPLAY_RUN_ID,
  REPLAY_USER_ID,
  REPLAY_ACCOUNT_ID,
  daysAgo,
} from "@/lib/replay";
import { replayWorkList } from "@/lib/replay/replay";
// The work list's read, at a row's depth, as the morning run's up-front call asks it (BOOK_READ).
import { BOOK_READ } from "@/lib/agent/engine/agents/morning-run";
import { thesesIn } from "@/lib/agent/stock-table";

const FLOOR = 41.4;
const AVG_COST = 39.83;
/** The price on 09-17, the morning after the first decline. */
const PRICE_NEXT_DAY = 40.2;
/** A decline note of the real one's shape (paraphrased): holding, and the level to act on. */
const NOTE =
  "Holding to see whether it recovers. " +
  "If this sale is declined, the stop should move up to about $40.50.";

const iotThesis = (over: Record<string, unknown> = {}) =>
  thesisRow({
    id: "t_iot",
    ticker: "IOT",
    status: "HOLDING",
    horizon: "TARGET",
    triggers: [
      {
        id: "trg_floor",
        predicate: { watch: "price", is: "below", value: FLOOR },
        action: "EXIT",
        rationale: "Protective floor.",
        fireMode: "DO_IT",
        source: "PRINCIPAL",
      },
    ],
    ...over,
  });

const iotPosition = () =>
  positionRow({ id: "pos_iot", symbol: "IOT", avgCost: AVG_COST, quantity: 230 });
// Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
const iotOpening = () => openingOrderRow(iotPosition(), "t_iot");

/** A protective sale the principal saw and declined. */
const declinedSaleOrder = (over: Record<string, unknown> = {}) => ({
  id: "ord_declined",
  positionId: "pos_iot",
  userId: REPLAY_USER_ID,
  accountId: REPLAY_ACCOUNT_ID,
  environment: "PAPER",
  symbol: "IOT",
  side: "SELL",
  intent: "CLOSE",
  orderType: "MARKET",
  quantity: 230,
  status: "REJECTED",
  closeReason: "STOP",
  rejectionMessage: NOTE,
  // expiresAt set = a card was actually staged in front of him.
  expiresAt: daysAgo(0),
  createdAt: daysAgo(1),
  ...over,
});

const runRow = () => ({
  id: REPLAY_RUN_ID,
  status: "RUNNING",
  mode: "MORNING_PLAN",
  agentConfigId: REPLAY_ANALYST_ID,
  parameters: {},
  startedAt: new Date(),
  completedAt: null,
});

type ThesisOut = { ticker: string; needsAction?: { kind?: string; rejectMessage?: string | null } | null };

/** Each stock's thesis in the read's one list (`data.stocks.rows[].thesis`). */
const rowsFrom = (result: unknown): ThesisOut[] => thesesIn((result as { data?: unknown }).data) as unknown as ThesisOut[];

/**
 * The ratchet refuses ONE OP, not the whole call — `update_thesis` returns
 * `ok: true` with the refusal inside `data.trigger_ops` (TRIGGERS.md §8).
 * Asserting on the harness's top-level `refused` here would pass whether
 * the edit landed or not, which is the shape that shipped four dead rules.
 */
const floorOp = (result: unknown) => {
  const ops = (result as { data?: { trigger_ops?: Array<{ id: string; ok: boolean; reason?: string }> } })
    .data?.trigger_ops;
  return ops?.find((o) => o.id === "trg_floor");
};
/** The card a save hands back: the stock's triggers, each as its sentence. */
const cardSays = (result: unknown) =>
  (result as { data?: { card?: { triggers?: string[] } } }).data?.card?.triggers ?? [];

describe("DAV-315 — a declined sale becomes the next run's job", () => {
  it("1. get_stocks puts the declined sale on the work list, with the note", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", {
      seed: {
        thesis: [iotThesis()],
        position: [iotPosition()],
        order: [iotOpening(), declinedSaleOrder()],
      },
      args: BOOK_READ,
      quotes: { IOT: PRICE_NEXT_DAY },
    });

    const iot = rowsFrom(result).find((t) => t.ticker === "IOT");
    expect(iot).toBeDefined();
    expect(iot!.needsAction?.kind).toBe("SALE_DECLINED");
    // The principal's own words have to reach the run, not a summary of them.
    expect(iot!.needsAction?.rejectMessage).toContain("$40.50");
  });

  it("5. a declined TARGET sale is not work — that one means 'let it run'", async () => {
    const { result } = await replayTool("get-stocks", "getStocks", {
      seed: {
        thesis: [iotThesis()],
        position: [iotPosition()],
        order: [iotOpening(), declinedSaleOrder({ closeReason: "TARGET" })],
      },
      args: BOOK_READ,
      quotes: { IOT: PRICE_NEXT_DAY },
    });

    const iot = rowsFrom(result).find((t) => t.ticker === "IOT");
    expect(iot?.needsAction?.kind).not.toBe("SALE_DECLINED");
  });

  it("2. the run may not lower the floor after a decline: only the principal does", async () => {
    const { result } = await replayTool("update-thesis", "updateThesis", {
      seed: {
        thesis: [iotThesis()],
        position: [iotPosition()],
        order: [iotOpening(), declinedSaleOrder()],
      },
      args: {
        thesis_id: "t_iot",
        edit_triggers: [{ id: "trg_floor", value: 40.5, rationale: "Just under the gap-day close." }],
        rationale:
          "You declined the $41.40 sale to give it room. Re-drawn to $40.50, just under the gap-day close.",
      },
      quotes: { IOT: PRICE_NEXT_DAY },
    });

    expect(floorOp(result)?.ok).toBe(false);
    expect(floorOp(result)?.reason ?? "").toMatch(/only the owner lowers a floor on a stock we own/i);
    expect(cardSays(result)).toContain(`Sell if below $${FLOOR.toFixed(2)}`);
  });

  it("3. the same lowering with no declined sale is still refused", async () => {
    const { result } = await replayTool("update-thesis", "updateThesis", {
      seed: {
        thesis: [iotThesis()],
        position: [iotPosition()],
        order: [iotOpening()],
      },
      args: {
        thesis_id: "t_iot",
        edit_triggers: [{ id: "trg_floor", value: 40.5, rationale: "Giving it room." }],
        rationale: "Giving it room.",
      },
      quotes: { IOT: PRICE_NEXT_DAY },
    });

    // The ratchet is otherwise exactly as it was — DAV-185 still stands.
    expect(floorOp(result)?.ok).toBe(false);
    expect(floorOp(result)?.reason ?? "").toMatch(/only the owner lowers a floor on a stock we own/i);
    expect(cardSays(result)).toContain(`Sell if below $${FLOOR.toFixed(2)}`);
  });

  it("4. a note saying why the analyst holds answers it; a run that writes nothing on IOT still owes it", async () => {
    const seed = {
      researchRun: [runRow()],
      thesis: [iotThesis()],
      position: [iotPosition()],
      order: [iotOpening(), declinedSaleOrder()],
      runEvent: [
        {
          id: "ev_summary",
          runId: REPLAY_RUN_ID,
          type: "run_summary",
          title: "Run summary",
          message: "Reviewed the book.",
          payload: {},
          createdAt: new Date(),
        },
      ],
    };
    // The 09-21 shape: a note and nothing else. This row used to be seeded
    // by hand, and from 2026-08-25 update_thesis could not write it — every
    // call counted its own review stamp as a change.
    const review = await replayTool("update-thesis", "updateThesis", {
      seed,
      args: { thesis_id: "t_iot", rationale: "Looked at it again; holding for now." },
      quotes: { IOT: PRICE_NEXT_DAY },
    });
    // The double applies no column defaults; production stamps every row.
    const written = (review.db.store.thesisUpdate ?? []).map((u: Record<string, unknown>): Record<string, unknown> => ({ ...u, timestamp: u.timestamp ?? new Date() }));
    expect(written.map((u) => u.type)).toEqual(["REVIEWED"]);

    const answered = await replayWorkList({
      seed: { ...seed, thesis: [review.db.store.thesis[0]], thesisUpdate: written },
      quotes: { IOT: PRICE_NEXT_DAY },
    });
    expect(answered.failed).toBeNull();
    expect(answered.owed).toEqual([]);
    expect(answered.missing).toBeNull();

    // The flag still puts IOT on the run's list: no row on it, still owed.
    const silent = await replayWorkList({ seed, quotes: { IOT: PRICE_NEXT_DAY } });
    expect(silent.failed).toBeNull();
    expect(silent.owed).toEqual(["IOT"]);
    expect(silent.message).toContain("IOT (possible sell");
  });
});
