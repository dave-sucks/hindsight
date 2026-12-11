/**
 * watch_again — a stock back on watch: one we sold, or one promoted and not
 * bought again. Every line that needs a position comes off (a sale, a trim, an
 * add, a line counted from our buy or our cost; expert review 4.3-5); its buy
 * goes on with edit_triggers. The rules are the save's (`saveThesis`,
 * update-thesis.ts). The answer ends with the watch's triggers against the
 * price, "No buy" when nothing can buy it (thesis-reply.ts).
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { inOwnWords, saveThesis } from "@/lib/agent/tools/update-thesis";
import { withTriggersNow, withoutCard } from "@/lib/agent/tools/thesis-reply";
import { withReplyLines } from "@/lib/agent/reply-lines";

export const watchAgain = withReplyLines(defineTool({
  description:
    "For a stock we sold, or one promoted and not bought again: puts it back on watch. Every line that needs a position comes off: a sale, a trim, an add, and a line counted from our buy or our cost. Give it a buy or a review with edit_triggers.",
  schema: z.object({ thesis_id: z.string().describe("The stock's thesis id.") }),
  ui: "thesis-card" as const,
  gateLog: "watch_again",
  progressLabel: () => "Watching it again",
  forModel: withoutCard,
  execute: async (args, ctx) =>
    withTriggersNow(inOwnWords(await saveThesis({ thesis_id: args.thesis_id, change_status: "WATCHING" }, ctx), "watch_again"), args.thesis_id, ctx),
}));
