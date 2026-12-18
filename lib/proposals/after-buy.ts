/**
 * The run after a buy or an add fills: one per filled order, whatever brought
 * it (an approved proposal, a buy with approvals off, an Auto buy, an add, a
 * Trade-ticket buy). The fill puts on only the floor (thesis-flips.ts); this
 * run puts on the playbook's holding triggers, tailored to the stock, and
 * writes the trade's note when nobody has, or a note to the owner when the
 * holding needs them (a floor the price is already past). lib/inngest/functions/after-buy-run.ts
 * runs it; its agent is lib/agent/engine/agents/after-buy.ts.
 */
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { levelSlotOf, typedPriceOf } from "@/lib/agent/triggers/price-levels";
import { loadIndicatorSnapshots } from "@/lib/market-data/load-indicators";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { normalDays } from "@/lib/agent/triggers/distance";
import { autoTradeLine } from "@/lib/agent/triggers/do-it";
import { CAME_OFF_AT_FILL } from "@/lib/agent/triggers/filled";
import type { Trigger } from "@/lib/agent/triggers/types";
import { sendRunLostEmail } from "@/lib/emails/run-lost";
import type { Left } from "@/lib/inngest/retry-then-tell";

/** Sent once a buy or an add has filled. */
export const BUY_FILLED = "app/buy.filled";

/** Asks for the run after this fill. Never throws: a fill is never undone for its run. */
export async function sendBuyFilled(orderId: string): Promise<void> {
  try {
    await inngest.send({ name: BUY_FILLED, data: { orderId } });
  } catch (err) {
    console.warn(`[after-buy] could not send ${BUY_FILLED} for ${orderId}:`, err instanceof Error ? err.message : err);
  }
}

/** The run on this fill whose work is done: one that finished, or one that wrote on the stock before it failed. Null when none. */
export async function afterBuyDoneBy(orderId: string): Promise<string | null> {
  const runs = await prisma.researchRun.findMany({ where: { mode: "AFTER_BUY", parameters: { path: ["orderId"], equals: orderId } }, select: { id: true, status: true } });
  const finished = runs.find((r) => r.status === "COMPLETE");
  if (finished) return finished.id;
  if (runs.length === 0) return null;
  const wrote = await prisma.thesisUpdate.findFirst({ where: { runId: { in: runs.map((r) => r.id) } }, select: { runId: true } });
  return wrote?.runId ?? null;
}

/** What a failed After the buy leaves to do (lib/inngest/retry-then-tell.ts). */
export async function buyLeft(data: { orderId: string }): Promise<Left> {
  if (!(await loadAfterBuyFacts(data.orderId))) return "done";
  return (await afterBuyDoneBy(data.orderId)) ? "done" : "retry";
}

export async function tellBuy(data: { orderId: string }): Promise<void> {
  const facts = await loadAfterBuyFacts(data.orderId);
  if (!facts) return;
  const sent = await sendRunLostEmail({
    accountId: facts.accountId,
    userId: facts.userId,
    ticker: facts.ticker,
    subject: `${facts.ticker}: After the buy didn't run`,
    body: `${facts.ticker} filled at $${facts.fillPrice.toFixed(2)}, but After the buy didn't finish, so its holding triggers aren't on. ${facts.floor ? `It still has "${facts.floor.sentence}".` : "It has no floor."}`,
  });
  // Unsent, the step fails and is tried again.
  if (!sent) throw new Error(`the email about ${facts.ticker}'s After the buy didn't send`);
}

/** The trade the run is sent: what filled, the floor, what led to it, and its note. */
export interface AfterBuyFacts {
  orderId: string;
  ticker: string;
  thesisId: string;
  analystId: string;
  userId: string;
  accountId: string;
  environment: "PAPER" | "LIVE";
  added: boolean;
  fillPrice: number;
  shares: number;
  /** The stock's "Sell if below" after the fill, with its reason and its price when it is a price; null when it has none. */
  floor: { sentence: string; reason: string | null; price?: number | null } | null;
  /** A normal day's move for the stock, in dollars (the 14-day average true range); null when the chart has none. */
  atr?: number | null;
  /** The side of the holding: a short's floor sits above the price. */
  direction?: "LONG" | "SHORT" | null;
  /** The trigger that led to it, as it read when it fired. */
  trigger: string | null;
  /** The trade's note, when someone wrote it: the proposal's reason, or the chat's words. */
  note: string | null;
  /** After an add: the holding now. */
  holding: { shares: number; avgCost: number } | null;
  /** The stock's own lines the fill took off, each in its sentence: a buy's buys and Stop watching lines, an add's add (#1400). */
  cameOff?: string[];
}

/** The sentences of the lines a fill's Activity row took off (its triggerOps' removes, "Removed: …"). Pure. */
export function linesTakenOff(fieldChanges: unknown): string[] {
  const to = (fieldChanges as { triggerOps?: { to?: unknown } } | null)?.triggerOps?.to;
  if (!Array.isArray(to)) return [];
  return to.flatMap((o) => {
    const op = o as { op?: unknown; text?: unknown };
    return op?.op === "remove" && typeof op.text === "string" ? [op.text.replace(/^Removed: /, "")] : [];
  });
}

/** The facts of a filled buy or add on a stock we hold; null for anything else. */
export async function loadAfterBuyFacts(orderId: string): Promise<AfterBuyFacts | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, status: true, intent: true, side: true, createdAt: true, filledPrice: true, filledQty: true, rationale: true, triggerIds: true, thesisId: true, environment: true, position: { select: { analystId: true, avgCost: true, quantity: true } }, decision: { select: { runId: true } } },
  });
  const intent = order?.intent ?? (order?.side === "BUY" ? "OPEN" : null);
  if (!order || order.status !== "FILLED" || (intent !== "OPEN" && intent !== "ADD") || !order.thesisId || order.filledPrice == null) return null;
  const thesis = await prisma.thesis.findUnique({ where: { id: order.thesisId }, select: { id: true, ticker: true, status: true, direction: true, triggers: true, userId: true, accountId: true } });
  if (!thesis || thesis.status !== "HOLDING" || !order.position?.analystId) return null;

  const triggers = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
  const floor = triggers.find((t) => t.action === "EXIT" && levelSlotOf(t, thesis.direction) === "FLOOR");
  // The trigger a proposal answers is on the order; a buy sent at once is named by the fire of the run that made it.
  const firedWhere = order.triggerIds[0]
    ? { triggerId: order.triggerIds[0] }
    : order.decision?.runId
      ? { runId: order.decision.runId, triggerAction: { in: ["ENTER", "ADD"] } }
      : null;
  const fired = firedWhere
    ? await prisma.thesisUpdate.findFirst({
        where: { thesisId: thesis.id, type: "TRIGGER_FIRED", ...firedWhere },
        orderBy: { timestamp: "desc" },
        select: { summary: true, triggerAction: true, triggerCondition: true },
      })
    : null;
  // The note is the analyst's (stamped with this order), else the order's own words, unless those are the Auto trade's plain line.
  const stamped = await prisma.thesisUpdate.findFirst({ where: { tradeId: order.id, rationale: { not: null } }, orderBy: { timestamp: "desc" }, select: { rationale: true } });
  const autoLine = fired?.triggerAction ? autoTradeLine({ action: fired.triggerAction as Trigger["action"], predicate: fired.triggerCondition as unknown as Trigger["predicate"] }) : null;
  const own = order.rationale?.trim() && order.rationale.trim() !== autoLine ? order.rationale.trim() : null;
  // A normal day's move, for how far the floor sits from what we paid (expert review 5.6). None is said on a failed read.
  const atr = floor ? ((await loadIndicatorSnapshots([thesis.ticker]).catch(() => null))?.get(thesis.ticker)?.atr14 ?? null) : null;
  // What the fill took off: a buy's row moves the stock onto Holding (armHeldLadderOnFill), an add's names what it used (takeOffFilled).
  const fillRows = await prisma.thesisUpdate.findMany({
    where: { thesisId: thesis.id, type: { in: ["STATUS_CHANGED", "UPDATED"] }, ...(order.createdAt ? { timestamp: { gte: order.createdAt } } : {}) },
    orderBy: { timestamp: "desc" },
    select: { type: true, summary: true, fieldChanges: true },
  });
  const fillRow = fillRows.find((r) =>
    intent === "ADD"
      ? r.type === "UPDATED" && (r.summary ?? "").startsWith(CAME_OFF_AT_FILL)
      : r.type === "STATUS_CHANGED" && (r.fieldChanges as { status?: { to?: unknown } } | null)?.status?.to === "HOLDING",
  );
  return {
    orderId: order.id,
    ticker: thesis.ticker,
    thesisId: thesis.id,
    analystId: order.position.analystId,
    userId: thesis.userId,
    accountId: thesis.accountId,
    environment: order.environment === "LIVE" ? "LIVE" : "PAPER",
    added: intent === "ADD",
    fillPrice: order.filledPrice,
    shares: order.filledQty ?? 0,
    floor: floor ? { sentence: sentenceOf(floor), reason: floor.rationale?.trim() || null, price: typedPriceOf(floor) } : null,
    atr,
    direction: thesis.direction === "SHORT" ? "SHORT" : thesis.direction === "LONG" ? "LONG" : null,
    trigger: fired?.summary ?? null,
    note: stamped?.rationale?.trim() || own,
    holding: intent === "ADD" && order.position.quantity > 0 ? { shares: order.position.quantity, avgCost: order.position.avgCost } : null,
    cameOff: fillRow ? linesTakenOff(fillRow.fieldChanges) : [],
  };
}

const money = (n: number) => `$${n.toFixed(2)}`;
const shares = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(4)} shares`;

/**
 * Where the floor sits against the price just paid: how far under it, in % and in normal days' moves, or that
 * the price is already past it and the stock has no working floor. MU 2026-11-25: an add at $566.75 under an
 * $804 floor; the run was told only "Its floor: Sell if below $804" and left it, saying it came with the buy
 * (expert review 5.6). Empty when the floor isn't a typed price. Pure.
 */
export function floorDistance(f: Pick<AfterBuyFacts, "floor" | "fillPrice" | "atr" | "direction">): string {
  const line = f.floor?.price;
  if (line == null || !(f.fillPrice > 0)) return "";
  const short = f.direction === "SHORT";
  const gap = short ? line - f.fillPrice : f.fillPrice - line;
  const pct = (Math.abs(gap) / f.fillPrice) * 100;
  if (gap <= 0) {
    return ` It is ${money(Math.abs(gap))} (${pct.toFixed(1)}%) ${short ? "under" : "above"} the ${money(f.fillPrice)} just paid: the price is already past it, so the stock has no working floor.`;
  }
  const inDays = normalDays(gap, f.atr);
  const days = inDays != null && f.atr != null ? `, about ${inDays} normal days' moves (${money(f.atr)} a day)` : "";
  return ` It is ${pct.toFixed(1)}% ${short ? "above" : "under"} the ${money(f.fillPrice)} just paid${days}.`;
}

/** The run's message: the trade's facts, one line each, then its ask. Pure. */
export function afterBuyMessage(f: AfterBuyFacts): string {
  return [
    f.added
      ? `You added ${shares(f.shares)} of $${f.ticker} at ${money(f.fillPrice)}${f.holding ? `; you now hold ${shares(f.holding.shares)} at an average of ${money(f.holding.avgCost)}` : ""}.`
      : `You bought ${shares(f.shares)} of $${f.ticker} at ${money(f.fillPrice)}.`,
    f.floor ? `Its floor: ${f.floor.sentence}${f.floor.reason ? ` ("${f.floor.reason}")` : ""}.${floorDistance(f)}` : "It has no floor: no Sell if below trigger is on the stock.",
    ...(f.trigger ? [`It came from the trigger "${f.trigger}".`] : []),
    ...(f.cameOff?.length ? [`The fill took these off the stock: ${f.cameOff.map((l) => `"${l}"`).join("; ")}.`] : []),
    f.note ? `The trade's note: "${f.note}"` : "No one has written this trade's note yet.",
  ].join("\n");
}
