/**
 * set_catalyst_date — the day a stock's dated event lands, as the company or
 * a regulator set it; a guided window is no date (expert review 5.5-12), and
 * the next earnings report is never one: the report lines read it from the
 * earnings calendar (4.3-7). The pre-catalyst playbook's triggers count the
 * days to it. Agents sent it 7 times in the 90 days to 2026-11-18. The rules
 * are the save's (`saveThesis`, update-thesis.ts).
 *
 * The answer says what the date moved (4.3-6): each of the stock's lines that
 * counts from it, with the day it can first fire (fire-date.ts), and on a
 * watch the playbook's lines the stock lacks, as the Writer reads after its
 * save. BBIO, Nov 25: its FDA date moved to Feb 4, 2027, and nothing said its
 * look after the decision now fell on Feb 5, or that the window buys were off.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import { saveThesis } from "@/lib/agent/tools/update-thesis";
import { thesisFields } from "@/lib/agent/tools/thesis-fields";
import { withTriggersNow, withoutCard } from "@/lib/agent/tools/thesis-reply";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { conditionsOf, sentenceOf, shapeOf } from "@/lib/agent/triggers/condition";
import { fireDateLabel, firstFireDate } from "@/lib/agent/triggers/fire-date";
import { missingPlaybookTriggers } from "@/lib/agent/knowledge/playbooks";
import { loadPlaybook } from "@/lib/agent/knowledge/load-playbook";
import type { Trigger } from "@/lib/agent/triggers/types";
import { withReplyLines } from "@/lib/agent/reply-lines";

const F = thesisFields();

/** A line whose condition counts days from the event date. */
const countsFromTheEvent = (t: Trigger) => {
  try {
    const w = shapeOf(t.predicate);
    return w != null && conditionsOf(w).some((c) => c.watch === "from_date" && c.variable === "event");
  } catch {
    return false;
  }
};

/** What the new date means for the stock's lines: each dated line's first day, and a watch's missing playbook lines. */
export function eventDateLines(o: {
  ticker: string;
  triggers: Trigger[];
  event: Date | null;
  now: Date;
  missing: Array<{ ref: string; sentence: string; fires?: string | null }>;
}): string[] {
  const dated = o.triggers.filter(countsFromTheEvent);
  const out = dated.length
    ? dated.map((t) => {
        const fires = firstFireDate(t.predicate, { now: o.now, event: o.event });
        return `${sentenceOf(t)}: ${fires ? fireDateLabel(fires) : "no day ahead (its window is open now or has passed)"}.`;
      })
    : [`None of ${o.ticker}'s lines counts from the event date.`];
  for (const m of o.missing) out.push(`Not on ${o.ticker}, from its playbook: ${m.sentence}${m.fires ? ` (${m.fires} if put on)` : ""} [${m.ref}].`);
  return out;
}

export const setCatalystDate = withReplyLines(defineTool({
  description:
    "Sets the day a stock's dated event lands, once the company or a regulator has set it (an FDA decision date, a vote, a readout on a named day); the pre-catalyst triggers count the days to it. " +
    "Never the next earnings report: the report lines read that from the earnings calendar. The answer lists each line that counts from the date with the day it can first fire, and the playbook's lines the stock lacks.",
  schema: z.object({
    thesis_id: z.string().describe("The stock's thesis id."),
    catalyst_date: F.catalyst_date,
  }),
  ui: "thesis-card" as const,
  gateLog: "set_catalyst_date",
  progressLabel: () => "Setting the catalyst date",
  forModel: withoutCard,
  execute: async (args, ctx) => {
    const saved = await saveThesis({ thesis_id: args.thesis_id, catalyst_date: args.catalyst_date }, ctx);
    const data = saved.data as Record<string, unknown> | null;
    if (!data || data.ok === false) return saved;
    const row = await prisma.thesis
      .findFirst({ where: { id: args.thesis_id, userId: ctx.userId }, select: { ticker: true, status: true, setupId: true, catalystDate: true, triggers: true } })
      .catch(() => null);
    if (!row) return withTriggersNow(saved, args.thesis_id, ctx);
    const triggers = parseTriggersResilient(row.triggers).triggers as Trigger[];
    const now = new Date();
    // The playbook's watch lines matter on a watch: a holding's come with the buy.
    const templates = row.status === "WATCHING" && row.setupId ? await loadPlaybook(ctx.accountId, row.setupId) : null;
    const lines = eventDateLines({
      ticker: row.ticker,
      triggers,
      event: row.catalystDate,
      now,
      missing: missingPlaybookTriggers(templates, triggers, { now, event: row.catalystDate }),
    });
    return withTriggersNow({ ...saved, data: { ...data, counts_from_the_date: lines } }, args.thesis_id, ctx);
  },
}));
