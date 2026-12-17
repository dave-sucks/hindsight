/**
 * the_analyst: the analyst the chat works for, at the end of its instructions. Pinned, the analyst and its id
 * (lib/agent/analyst-brief.ts); at the portfolio level, the book's analysts, a line each (analystsTable). Every other
 * agent reads its analyst through get_analysts, an up-front call on its record.
 */
import { floorsLine } from "@/lib/agent/analyst-brief";
import { analystsText, pinnedAnalystText } from "@/lib/agent/system-prompts/chat";
import type { Fact } from "./fact";
import { analystOf, floorSettingOf, roomOf } from "./rows";

export const theAnalyst: Fact = {
  // Pinned: the analyst, its holdings in its stocks on each message. At the portfolio level: each analyst's room, for a buy (expert review 2.5-10).
  chat: async (run) => {
    if (!run.subject.analystId) {
      const { bookAnalysts } = await import("@/lib/agent/analyst-scope");
      const rooms = analystsText(await bookAnalysts(run.subject, []).catch(() => []));
      // The floor setting is the account's: pinned, it is among the analyst's rules; here it follows the rooms.
      return rooms ? `${rooms}\n${floorsLine(await floorSettingOf(run, run.subject.accountId))}` : rooms;
    }
    const a = await analystOf(run, run.subject.analystId);
    if (!a) return null;
    const room = await roomOf(a);
    return pinnedAnalystText(a, room && { ...room, held: [] });
  },
};
