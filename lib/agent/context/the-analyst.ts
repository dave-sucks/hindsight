/**
 * the_analyst: the analyst a run works for (lib/agent/analyst-brief.ts), with
 * its room (its slots, counted as place_trade counts them) wherever a buy is
 * one of the run's choices. Pinned, the chat's first line names the analyst
 * and its id; at the portfolio level, the chat reads each analyst's room
 * (its slots against its limit, its trade size and the most in one stock);
 * so does the Portfolio Manager, on the account.
 */
import { analystBrief } from "@/lib/agent/analyst-brief";
import { analystsText, pinnedAnalystText } from "@/lib/agent/system-prompts/chat";
import type { Fact } from "./fact";
import { analystOf, roomOf } from "./rows";

export const theAnalyst: Fact = {
  // On a stock its analyst doesn't hold, a buy is one of the choices: its room. On a holding, an add takes no new slot.
  thesis: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    if (!a) return null;
    const room = await roomOf(a);
    return analystBrief(a, room?.held.includes(run.subject.ticker.toUpperCase()) ? null : room);
  },
  analyst: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? analystBrief(a, await roomOf(a)) : null;
  },
  // The account: each analyst's room, the chat's lines at the portfolio level, with a paused analyst that still holds or watches a stock in this book (expert review 5.7-5).
  account: async (run) => {
    const { analystRoomLines } = await import("@/lib/agent/analyst-scope");
    const withStocks = await analystsWithStocks(run.subject).catch(() => []);
    return analystsText(await analystRoomLines(run.subject.accountId, withStocks).catch(() => []));
  },
  // Pinned: the analyst, its holdings in its stocks on each message. At the portfolio level: each analyst's room, for a buy (expert review 2.5-10).
  chat: async (run) => {
    if (!run.subject.analystId) {
      const { analystRoomLines } = await import("@/lib/agent/analyst-scope");
      return analystsText(await analystRoomLines(run.subject.accountId, []).catch(() => []));
    }
    const a = await analystOf(run, run.subject.analystId);
    if (!a) return null;
    const room = await roomOf(a);
    return pinnedAnalystText(a, room && { ...room, held: [] });
  },
};

/** The analysts that hold or watch a stock in this book, on or paused. */
async function analystsWithStocks(book: { accountId: string; environment: "PAPER" | "LIVE" }): Promise<string[]> {
  const { prisma } = await import("@/lib/prisma");
  const [open, theses] = await Promise.all([
    prisma.position.findMany({ where: { accountId: book.accountId, environment: book.environment, status: "OPEN" }, select: { analystId: true } }),
    prisma.thesis.findMany({
      where: { status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfig: { accountId: book.accountId, tradingEnvironment: book.environment } } },
      select: { researchRun: { select: { agentConfigId: true } } },
    }),
  ]);
  return [...new Set([...open.map((p) => p.analystId), ...theses.map((t) => t.researchRun?.agentConfigId).filter((id): id is string => !!id)])];
}
