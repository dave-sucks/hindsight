/**
 * stop_watching — a stock we watch, dropped: the thesis retires as DROPPED with
 * the reason as its last line, as a fired Stop watching trigger retires it
 * (lib/agent/triggers/stop-watching.ts). A stock we never covered is passed on
 * with pass_on_stock; a stock we hold is sold. The rules are the save's
 * (`saveThesis`, update-thesis.ts), and the watch ends through the one write that
 * ends a watch (`endWatch`, lib/proposals/watch-ends.ts).
 *
 * The reason is the stock's closing note: a closed stock takes no note after
 * it, so the full note goes here. Expert review 4.3-4: NTNX (Nov 24) and CRM
 * (Dec 3) each wrote a fuller note after stopping the watch, and it was refused.
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { inOwnWords, saveThesis } from "@/lib/agent/tools/update-thesis";
import { withoutCard } from "@/lib/agent/tools/thesis-reply";
import { withReplyLines } from "@/lib/agent/reply-lines";

const schema = z.object({
  thesis_id: z.string().describe("The stock's thesis id."),
  reason: z
    .string()
    .min(10)
    .describe("The stock's closing note, written by How you write like any note: what happened to the company or the stock, and why it ends the watch. No note follows it: the stock is closed."),
});

export const stopWatching = withReplyLines(defineTool({
  description: "For a stock we watch: stops watching it. The stock shows as Stopped watching, with your reason as its closing note, so write it in full here: no note follows it. A stock we hold is sold with sell.",
  schema,
  // A one-stock run stops watching its own stock.
  schemaFor: (ctx) => (ctx.runStock ? schema.omit({ thesis_id: true }) : schema),
  fromRun: (ctx) => (ctx.runStock ? { thesis_id: ctx.runStock.thesisId } : null),
  ui: "thesis-card" as const,
  gateLog: "stop_watching",
  progressLabel: () => "Stopping the watch",
  forModel: withoutCard,
  execute: async (args, ctx) => {
    // The save checks first (whose stock it is, whether it can end), then ends the watch through endWatch
    // (lib/proposals/watch-ends.ts), which cancels its working buys before it retires the stock.
    const save = (c: typeof ctx) => saveThesis({ thesis_id: args.thesis_id, change_status: "ARCHIVED", rationale: args.reason }, c);
    return inOwnWords(await save(ctx), "stop_watching");
  },
}));
