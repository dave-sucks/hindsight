/**
 * the_analyst: the analyst a run works for (lib/agent/analyst-brief.ts), the
 * same text on every run of that analyst so it caches (docs/plans/TOOLS.md,
 * the stable prefix). Pinned, the chat's first line names the analyst and its
 * id; at the portfolio level, the chat reads each analyst's room (its slots
 * against its limit, its trade size and the most in one stock); so does the
 * Portfolio Manager, on the account.
 *
 * analyst_room: its room (its slots, counted as place_trade counts them),
 * in the first message, wherever a buy is one of the run's choices: it moves
 * between two runs of the same analyst.
 */
import { analystBrief, floorsLine } from "@/lib/agent/analyst-brief";
import { capacityLine } from "@/lib/agent/capacity";
import { analystsText, pinnedAnalystText } from "@/lib/agent/system-prompts/chat";
import type { Fact } from "./fact";
import { accountStocksOf, analystOf, floorSettingOf, roomOf } from "./rows";

export const analystRoom: Fact = {
  // On a stock its analyst doesn't hold, a buy is one of the choices: its room. On a holding, an add takes no new slot.
  thesis: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    if (!a) return null;
    const room = await roomOf(a);
    return room?.held.includes(run.subject.ticker.toUpperCase()) ? null : capacityLine(room);
  },
  analyst: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? capacityLine(await roomOf(a)) : null;
  },
};

export const theAnalyst: Fact = {
  thesis: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? analystBrief(a) : null;
  },
  analyst: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? analystBrief(a) : null;
  },
  // The account: each analyst of this book's room (paper or live), the chat's lines at the portfolio level, with a paused analyst that still holds or watches a stock in it (expert review 5.7-5).
  account: async (run) => {
    const { analystRoomLines } = await import("@/lib/agent/analyst-scope");
    const withStocks = await accountStocksOf(run, run.subject).then((b) => b.analystIds, () => []);
    return analystsText(await analystRoomLines(run.subject, withStocks).catch(() => []));
  },
  // Pinned: the analyst, its holdings in its stocks on each message. At the portfolio level: each analyst's room, for a buy (expert review 2.5-10).
  chat: async (run) => {
    if (!run.subject.analystId) {
      const { analystRoomLines } = await import("@/lib/agent/analyst-scope");
      const rooms = analystsText(await analystRoomLines(run.subject, []).catch(() => []));
      // The floor setting is the account's: pinned, it is among the analyst's rules; here it follows the rooms.
      return rooms ? `${rooms}\n${floorsLine(await floorSettingOf(run, run.subject.accountId))}` : rooms;
    }
    const a = await analystOf(run, run.subject.analystId);
    if (!a) return null;
    const room = await roomOf(a);
    return pinnedAnalystText(a, room && { ...room, held: [] });
  },
};

