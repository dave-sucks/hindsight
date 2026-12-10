// An analyst's tool settings, book and broker keys: what a write runs with. A pinned
// chat loads them at the route; the Master Chat loads them per stock, for its analyst.
import { prisma } from "@/lib/prisma";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { analystToolSettings, type AnalystToolSettings, type ToolContext } from "@/lib/agent/tool-context";
import { mostInOneStock, tradeSizeOf } from "@/lib/agent/position-sizing";
import { capacityLine, type AnalystCapacity } from "@/lib/agent/capacity";
import { analystSlots, capacityFrom, slotRows, type SlotRow } from "@/lib/agent/slots";
import type { AlpacaCredentials } from "@/lib/alpaca";
import { isAccountRun } from "@/lib/agent/portfolio-manager/limits";

type Book = "PAPER" | "LIVE";

/** Runs made for the whole account, with no analyst of their own (the chat, and every run whose record's subject is the account): each write acts for the stock's own analyst. */
export const accountWide = (ctx: Pick<ToolContext, "runMode" | "subject">): boolean => ctx.runMode === "PRINCIPAL_CHAT" || isAccountRun(ctx);

/** A thesis's analyst: the pinned one, else the analyst of the run that wrote it. */
export const analystOf = (t: { researchRun?: { agentConfigId?: string | null } | null }, pinned?: string | null): string | null =>
  pinned ?? t.researchRun?.agentConfigId ?? null;

export type AnalystScope = AnalystToolSettings & { analystId: string; runEnvironment: Book; alpacaCreds?: AlpacaCredentials };

export async function analystScope(
  ac: Parameters<typeof analystToolSettings>[0] & { id: string; tradingEnvironment: string | null },
  userId: string,
  book?: Book,
): Promise<AnalystScope> {
  const runEnvironment = book ?? ((ac.tradingEnvironment as Book | null) || "PAPER");
  const [watchlist, creds] = await Promise.all([getWatchlistSymbols(ac.id), resolveAlpacaCredentials(userId, runEnvironment)]);
  return { ...analystToolSettings(ac, watchlist), analystId: ac.id, runEnvironment, alpacaCreds: creds ?? undefined };
}

/** An account-wide run acting for this analyst (in this book, else the analyst's). Any other run, or the same analyst, is unchanged. */
export async function forTheStock(ctx: ToolContext, analystId: string | null, book?: Book): Promise<ToolContext> {
  if (!accountWide(ctx) || !analystId || analystId === ctx.analystId) return ctx;
  const ac = await prisma.agentConfig.findFirst({ where: { id: analystId, accountId: ctx.accountId } });
  return ac ? { ...ctx, ...(await analystScope(ac, ctx.userId, book)) } : ctx;
}

// The Master Chat sells for the stock's holder: the one open position's analyst, in
// that position's book. Two holders: a question naming both.
export async function forHeldStock(ctx: ToolContext, ticker: string): Promise<{ ctx: ToolContext; question?: string }> {
  if (!accountWide(ctx) || ctx.analystId) return { ctx };
  const open = await prisma.position.findMany({
    where: { accountId: ctx.accountId, symbol: ticker, status: "OPEN" },
    select: { analystId: true, environment: true, analyst: { select: { name: true } } },
  });
  const books = [...new Map(open.map((p) => [`${p.analystId}:${p.environment}`, p])).values()];
  if (books.length > 1) {
    const who = books.map((p) => `${p.analyst?.name ?? p.analystId} (${p.environment})`).join(" and ");
    return { ctx, question: `$${ticker} is held by ${who}. Which one? Pin the chat to that analyst and ask again.` };
  }
  return { ctx: books[0] ? await forTheStock(ctx, books[0].analystId, books[0].environment as Book) : ctx };
}

type RoomAnalyst = Parameters<typeof analystToolSettings>[0] & { id: string; name: string; enabled: boolean };

/** One analyst's room in its own book, for the chat pinned to it: its slots as place_trade counts them (lib/agent/slots.ts). */
export async function analystRoom(a: { id: string; maxOpenPositions: number | null; tradingEnvironment: string }): Promise<AnalystCapacity> {
  return analystSlots(a, a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER");
}

/**
 * "Secular Compounder: Positions: 8 of 8 — this analyst is FULL. … Trade size $10,000; most in one stock $20,000."
 * The analysts of one book (paper or live): those on, and `holders` (paused ones with stocks in it).
 * `given`: the slots and the analysts that were on, as they stood on a past day, for a scored case
 * (scripts/hero-case-from-run.ts); a run reads them now.
 */
export async function analystRoomLines(book: { accountId: string; environment: Book }, holders: string[], given?: { rows: SlotRow[]; on: string[] }): Promise<string[]> {
  const analysts: RoomAnalyst[] = await prisma.agentConfig.findMany({
    where: given
      ? { accountId: book.accountId, id: { in: [...new Set([...given.on, ...holders])] } }
      : { accountId: book.accountId, tradingEnvironment: book.environment, OR: [{ enabled: true }, { id: { in: holders } }] },
    orderBy: { createdAt: "asc" },
  });
  const rows = given?.rows ?? (await slotRows(analysts.map((a) => a.id), book.environment));
  const on = (a: RoomAnalyst) => (given ? given.on.includes(a.id) : a.enabled);
  const room = (a: RoomAnalyst) => capacityFrom(rows, a);
  const money = (n: number | null) => (n == null ? "not set" : `$${Math.round(n).toLocaleString("en-US")}`);
  return analysts.map((a) => {
    // The numbers the tools use: the row as the tools read it, the trade size, the cap and the slot count.
    const s = analystToolSettings(a, []);
    return `${a.name}${on(a) ? "" : " (paused: no new buys)"}: ${capacityLine({ ...room(a), held: [] }) ?? "No position limit."} Trade size ${money(tradeSizeOf(s))}; most in one stock ${money(mostInOneStock(s))}.`;
  });
}
