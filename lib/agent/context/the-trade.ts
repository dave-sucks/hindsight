/**
 * the_trade: the trade we are in on a stock we hold. Who bought it, when, at
 * what, on which playbook, and every move to another analyst since. A held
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
 * The text is one pure function of the rows, so a replay or a test that has
 * them in hand writes it the same way.
 */
import { getSetup } from "@/lib/agent/knowledge/setups";
import { parseExpectation } from "@/lib/agent/expectation";
import { MOVE, moveOf } from "@/lib/proposals/move-card";
import type { Fact } from "./fact";

/** A recorded change of the stock's playbook or analyst, oldest first. */
export interface TradeChange {
  at: Date;
  setupId?: { from: string | null; to: string | null };
  analyst?: { from: string | null; to: string | null };
}

export interface TradeFacts {
  ticker: string;
  openedAt: Date;
  avgCost: number;
  shares: number;
  /** The analyst that holds it now. */
  analyst: string;
  /** The playbook the opening Order kept with its expectation, when it has one. */
  buySetupId?: string | null;
  /** The stock's playbook now. */
  setupId?: string | null;
  changes: readonly TradeChange[];
}

const named = (id: string | null | undefined): string | null => (id && id !== "NONE" ? (getSetup(id)?.name ?? id) : null);
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

/** "## The trade we're in", a line or three. */
export function theTradeText(f: TradeFacts): string {
  const moves = f.changes.filter((c) => c.analyst && c.at > f.openedAt);
  const buyer = moves[0]?.analyst?.from ?? f.analyst;
  const atTheBuy = playbookAtTheBuy(f);
  const playbook = named(atTheBuy);
  const on = atTheBuy === undefined ? "its playbook at the buy not recorded" : playbook ? `on ${playbook}` : "with no playbook named";
  const lines = [
    `Bought ${day(f.openedAt)} at ${money(f.avgCost)} by ${buyer}, ${on}; ${f.shares} shares now.`,
    ...moves.map((c) => `Moved from ${c.analyst!.from ?? "another analyst"} to ${c.analyst!.to ?? "this analyst"} on ${day(c.at)}, on the owner's approval.`),
  ];
  const now = named(f.setupId);
  lines.push(now ? `Its playbook now: ${now}.` : "Its playbook now: none.");
  return ["## The trade we're in", ...lines].join("\n");
}

export const theTrade: Fact = {
  thesis: async (run) => {
    const { prisma } = await import("@/lib/prisma");
    const { accountId, environment, analystId, ticker, thesisId } = run.subject;
    if (!ticker || !thesisId) return null;
    try {
      const [position, thesis, analyst] = await Promise.all([
        prisma.position.findFirst({
          where: { accountId, environment, symbol: ticker, status: "OPEN", ...(analystId ? { analystId } : {}) },
          orderBy: { openedAt: "desc" },
          select: { id: true, openedAt: true, avgCost: true, quantity: true },
        }),
        prisma.thesis.findUnique({ where: { id: thesisId }, select: { setupId: true } }),
        analystId ? prisma.agentConfig.findUnique({ where: { id: analystId }, select: { name: true } }) : null,
      ]);
      if (!position?.openedAt) return null;
      const [opening, updates, moves] = await Promise.all([
        prisma.order.findFirst({
          where: { positionId: position.id, OR: [{ intent: "OPEN" }, { intent: null, side: "BUY" }] },
          orderBy: { createdAt: "asc" },
          select: { expectation: true },
        }),
        // A stock's own edits, newest 500: its playbook and analyst changes are among them.
        prisma.thesisUpdate.findMany({ where: { thesisId, type: "UPDATED" }, orderBy: { timestamp: "desc" }, take: 500, select: { timestamp: true, fieldChanges: true } }),
        // Every move the owner approved (lib/proposals/move.ts): the card says from and to.
        prisma.order.findMany({ where: { positionId: position.id, intent: MOVE, status: "APPROVED" }, orderBy: { updatedAt: "asc" }, select: { updatedAt: true, move: true } }),
      ]);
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
