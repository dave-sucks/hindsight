/**
 * the_trade: the trade we are in on a stock we hold. Who bought it, when, at
 * what, on which playbook and why (the buy's own reason, its opening words),
 * each add since, and every move to another analyst. A held
 * stock's playbook is how that trade is managed, so the Holding refresh reads
 * where it came from before it says which playbook manages it now
 * (g-holding-none: MU, NVDA and CSCO were filed under no playbook on Dec 4
 * because their charts were weak, the way a watch's playbook is picked).
 *
 * The playbook at the buy: the one the buy's Order kept with its expectation
 * (since Dec 4, 2026, lib/agent/expectation.ts); before that, the one the
 * stock was on when the buy filled, from its recorded playbook changes; with
 * none recorded, the text says so rather than guess from today's.
 *
 * The moves: each approved move order on the position (lib/proposals/move.ts,
 * the card's from and to, approved by the owner), and the stock's recorded
 * analyst changes (the one-off moves of Dec 3, 2026 were written that way).
 *
 * The fills: the opening buy's and each add's price and shares, from their
 * Orders (an average price alone hid that MU was bought at $911.42 and added
 * to at $566.75: g-holding-none, third pass). Without fills recorded, the
 * position's average stands in for the buy's price.
 *
 * The text is one pure function of the rows, so a replay or a test that has
 * them in hand writes it the same way.
 */
import { NO_PLAYBOOK, playbookName } from "@/lib/agent/knowledge/setups";
import { parseExpectation } from "@/lib/agent/expectation";
import { fillLine } from "@/lib/agent/proposal-line";
import { MOVE, moveOf } from "@/lib/proposals/move-card";
import { MANUAL_RATIONALE } from "@/lib/trading/manual-order-rules";
import type { Fact } from "./fact";

/** A recorded change of the stock's playbook or analyst, oldest first. */
export interface TradeChange {
  at: Date;
  setupId?: { from: string | null; to: string | null };
  analyst?: { from: string | null; to: string | null };
}

/** One filled buy on the position: the opening one, or an add. */
export interface TradeFill {
  at: Date;
  price: number;
  shares: number;
  add: boolean;
  /** The order's intent and side, and the position's direction: the trade's word in the fill's line (`fillLine`). */
  intent?: string | null;
  side?: string;
  direction?: string | null;
}

export interface TradeFacts {
  ticker: string;
  openedAt: Date;
  avgCost: number;
  shares: number;
  /** The analyst that holds it now. */
  analyst: string;
  /** The filled buys on the position, oldest first; empty when none was recorded. */
  fills?: readonly TradeFill[];
  /** The opening Order's reason, as the buy wrote it. */
  buyReason?: string | null;
  /** The playbook the opening Order kept with its expectation, when it has one. */
  buySetupId?: string | null;
  /** The stock's playbook now. */
  setupId?: string | null;
  changes: readonly TradeChange[];
}

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const count = (n: number) => `${Number(n.toFixed(4))} share${n === 1 ? "" : "s"}`;

/** The buy's reason, its opening sentences to about 300 characters: why it was bought, in the buyer's words. */
export function openingWords(reason: string | null | undefined, max = 300): string | null {
  const text = (reason ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  let out = "";
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (out && out.length + 1 + s.length > max) break;
    out = out ? `${out} ${s}` : s;
    if (out.length >= max / 2) break;
  }
  return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
}

/**
 * The playbook the stock was on when the buy filled: the Order's, else the recorded changes around the buy.
 * Undefined when nothing recorded it; null when it was recorded as none.
 */
export function playbookAtTheBuy(f: Pick<TradeFacts, "openedAt" | "buySetupId" | "changes">): string | null | undefined {
  if (f.buySetupId) return f.buySetupId;
  const switches = f.changes.filter((c) => c.setupId);
  const before = switches.filter((c) => c.at <= f.openedAt).pop();
  if (before) return before.setupId!.to;
  const after = switches.find((c) => c.at > f.openedAt);
  if (after) return after.setupId!.from;
  return undefined;
}

/** A fill in the trade line's words (`fillLine`, lib/agent/proposal-line.ts), without the stock: the fact is the stock's. */
const fillOf = (x: TradeFill) =>
  fillLine({ intent: x.intent ?? (x.add ? "ADD" : "OPEN"), side: x.side ?? "BUY", direction: x.direction, shares: x.shares, price: x.price, at: x.at });

/** "## The trade we're in", a line or three. */
export function theTradeText(f: TradeFacts): string {
  const moves = f.changes.filter((c) => c.analyst && c.at > f.openedAt);
  const buyer = moves[0]?.analyst?.from ?? f.analyst;
  const atTheBuy = playbookAtTheBuy(f);
  const playbook = playbookName(atTheBuy);
  const on = atTheBuy === undefined ? "its playbook at the buy not recorded" : `on ${playbook === NO_PLAYBOOK ? `playbook ${NO_PLAYBOOK}` : playbook}`;
  const opening = f.fills?.find((x) => !x.add);
  // The Trade button's own words say "you", the owner: to an agent "you" is the agent (expert review F1-24).
  const why = openingWords(f.buyReason?.trim() === MANUAL_RATIONALE ? "Placed by the owner from the Trade button." : f.buyReason);
  const events: { at: Date; line: string }[] = [
    ...(f.fills ?? []).filter((x) => x.add).map((x) => ({ at: x.at, line: `An add: ${fillOf(x)}.` })),
    ...moves.map((c) => ({ at: c.at, line: `Moved from ${c.analyst!.from ?? "another analyst"} to ${c.analyst!.to ?? "this analyst"} on ${day(c.at)}, on the owner's approval.` })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const lines = [
    opening
      ? `The buy: ${fillOf(opening)}, by ${buyer}, ${on}.`
      : `Bought ${day(f.openedAt)} at ${money(f.avgCost)} by ${buyer}, ${on}.`,
    ...(why ? [`Its reason at the buy: "${why}"`] : []),
    ...events.map((e) => e.line),
    `${count(f.shares)} now, at an average ${money(f.avgCost)}.`,
  ];
  lines.push(`Its playbook now: ${playbookName(f.setupId)}.`);
  return ["## The trade we're in", ...lines].join("\n");
}

export const theTrade: Fact = {
  thesis: async (run) => {
    const [{ prisma }, { positionsOfTheses }] = await Promise.all([import("@/lib/prisma"), import("@/lib/trading/position-thesis")]);
    const { accountId, environment, analystId, ticker, thesisId } = run.subject;
    if (!ticker || !thesisId) return null;
    try {
      const [position, thesis, analyst] = await Promise.all([
        prisma.position.findFirst({
          where: { id: { in: [...(await positionsOfTheses([thesisId])).keys()] }, accountId, environment, status: "OPEN" },
          orderBy: { openedAt: "desc" },
          select: { id: true, openedAt: true, avgCost: true, quantity: true, direction: true },
        }),
        prisma.thesis.findUnique({ where: { id: thesisId }, select: { setupId: true } }),
        analystId ? prisma.agentConfig.findUnique({ where: { id: analystId }, select: { name: true } }) : null,
      ]);
      if (!position?.openedAt) return null;
      const [buys, updates, moves] = await Promise.all([
        // The buys on the position, oldest first: the opening one (its playbook, its reason) and each add.
        prisma.order.findMany({
          where: { positionId: position.id, OR: [{ intent: { in: ["OPEN", "ADD"] } }, { intent: null, side: "BUY" }] },
          orderBy: { createdAt: "asc" },
          take: 50,
          select: { intent: true, side: true, expectation: true, rationale: true, filledPrice: true, filledQty: true, filledAt: true, createdAt: true },
        }),
        // A stock's own edits, newest 500: its playbook and analyst changes are among them.
        prisma.thesisUpdate.findMany({ where: { thesisId, type: "UPDATED" }, orderBy: { timestamp: "desc" }, take: 500, select: { timestamp: true, fieldChanges: true } }),
        // Every move the owner approved (lib/proposals/move.ts): the card says from and to.
        prisma.order.findMany({ where: { positionId: position.id, intent: MOVE, status: "APPROVED" }, orderBy: { updatedAt: "asc" }, select: { updatedAt: true, move: true } }),
      ]);
      const opening = buys.find((o) => o.intent !== "ADD");
      const fromTo = (v: unknown) => {
        const o = v as { from?: unknown; to?: unknown } | null | undefined;
        return o && typeof o === "object" ? { from: typeof o.from === "string" ? o.from : null, to: typeof o.to === "string" ? o.to : null } : undefined;
      };
      const changes: TradeChange[] = updates
        .map((u) => {
          const fc = (u.fieldChanges ?? {}) as Record<string, unknown>;
          return { at: u.timestamp, setupId: fromTo(fc.setupId), analyst: fromTo(fc.analyst) };
        })
        .filter((c) => c.setupId || c.analyst)
        .reverse();
      for (const m of moves) {
        const card = moveOf(m.move);
        if (card) changes.push({ at: m.updatedAt, analyst: { from: card.fromAnalyst, to: card.toAnalyst } });
      }
      changes.sort((a, b) => a.at.getTime() - b.at.getTime());
      return theTradeText({
        ticker,
        openedAt: position.openedAt,
        avgCost: position.avgCost,
        shares: position.quantity,
        analyst: analyst?.name ?? "this analyst",
        fills: buys
          .filter((o) => o.filledPrice && o.filledQty)
          .map((o) => ({ at: o.filledAt ?? o.createdAt, price: o.filledPrice!, shares: o.filledQty!, add: o.intent === "ADD", intent: o.intent, side: o.side, direction: position.direction })),
        buyReason: opening?.rationale ?? null,
        buySetupId: parseExpectation(opening?.expectation)?.setupId ?? null,
        setupId: thesis?.setupId ?? null,
        changes,
      });
    } catch (err) {
      console.warn(`[context] the trade on ${ticker} couldn't be read:`, err instanceof Error ? err.message : err);
      return null;
    }
  },
};
