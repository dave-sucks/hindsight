/**
 * stop_watching — a stock we watch, dropped: the thesis retires as DROPPED with
 * the reason as its last line, as a fired Stop watching trigger retires it
 * (lib/agent/triggers/stop-watching.ts). A stock we never covered is passed on
 * with pass_on_stock; a stock we hold is sold. The rules are the save's
 * (`saveThesis`, update-thesis.ts).
 *
 * The reason is the stock's closing note: a closed stock takes no note after
 * it, so the full note goes here. Expert review 4.3-4: NTNX (Nov 24) and CRM
 * (Dec 3) each wrote a fuller note after stopping the watch, and it was refused.
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { inOwnWords, saveThesis } from "@/lib/agent/tools/update-thesis";
import { withoutCard } from "@/lib/agent/tools/thesis-reply";
import { ANALYST_STOPPED_WATCHING, cancelWorkingBuys } from "@/lib/proposals/watch-ends";

const schema = z.object({
  thesis_id: z.string().describe("The stock's thesis id."),
  reason: z
    .string()
    .min(10)
    .describe("The stock's closing note, written by How you write like any note: what happened to the company or the stock, and why it ends the watch. No note follows it: the stock is closed."),
});

export const stopWatching = defineTool({
  description: "For a stock we watch: stops watching it, and its thesis is retired as dropped. Your reason is the stock's closing note, so write it in full here: no note follows it. A stock we hold is sold with sell.",
  schema,
  // A one-stock run stops watching its own stock.
  schemaFor: (ctx) => (ctx.runStock ? schema.omit({ thesis_id: true }) : schema),
  fromRun: (ctx) => (ctx.runStock ? { thesis_id: ctx.runStock.thesisId } : null),
  ui: "thesis-card" as const,
  gateLog: "stop_watching",
  progressLabel: () => "Stopping the watch",
  forModel: withoutCard,
  execute: async (args, ctx) => {
    const save = (c: typeof ctx) => saveThesis({ thesis_id: args.thesis_id, change_status: "ARCHIVED", rationale: args.reason }, c);
    if (!ctx.dryRun) {
      // The save checks first (whose stock it is, whether it can end): a buy is cancelled only on a watch that would end.
      const check = await save({ ...ctx, dryRun: true });
      // A watch that wouldn't end goes on to the save, which refuses it in its own words.
      const d = check.data as { dry_run?: boolean; refused_fields?: Array<{ field: string }> };
      if (d?.dry_run && !d.refused_fields?.some((r) => r.field === "change_status")) {
        const working = await cancelWorkingBuys(args.thesis_id, ANALYST_STOPPED_WATCHING);
        if ("refused" in working) return { summary: working.refused, data: { ok: false, error: "buy_not_cancelled", message: working.refused }, sources: [] };
      }
    }
    return inOwnWords(await save(ctx), "stop_watching");
  },
});
