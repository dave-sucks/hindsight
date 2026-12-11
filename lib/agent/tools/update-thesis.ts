/**
 * update_thesis — patch a durable thesis without rewriting it.
 *
 * Replaces the old "rewrite the whole thesis on every touch" pattern.
 * Each call:
 *   1. Loads the current Thesis row (by id, scoped to this analyst).
 *   2. Applies the patch — only the fields the agent passes are changed.
 *   3. Computes a structured diff and writes ONE ThesisUpdate row with the
 *      diff, rationale, signals cited, and price/position context at the
 *      moment of the update.
 *
 * Design notes:
 * - Updates do NOT chain via parentThesisId. The activity log IS the chain.
 *   parentThesisId is reserved for genuine thesis replacements via
 *   record_thesis (when direction or core belief shifts so significantly
 *   the agent wants a clean break).
 * - Status transitions go through a separate `change_status` field:
 *   ARCHIVED (stop_watching) and WATCHING (watch_again), each a deliberate
 *   transition with its own ThesisUpdate line.
 * - Triggers change one at a time (DAV-242): `add_triggers`, `edit_triggers`
 *   by id, `remove_trigger_ids`, and the entry / target / stop arguments are
 *   the same ops on the buy / target / floor trigger. Every op is its own
 *   line in the activity log; a refused op is reported by id and the rest
 *   of the call lands. See lib/agent/triggers/ops.ts.
 */

import { loadStopCap } from "@/lib/trading/auto-stop";
import type { StopCap } from "@/lib/agent/triggers/stop-cap";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import { TRIGGER_EDITS, VERDICTS, thesisFields } from "@/lib/agent/tools/thesis-fields";
import { prisma } from "@/lib/prisma";
import { analystOf, forTheStock } from "@/lib/agent/analyst-scope";
// An account run's note is not the analyst's review (the clock keeps counting).
import { isAccountRun } from "@/lib/agent/portfolio-manager/limits";
import {
  parseTriggersResilient,
  triggersInputArraySchema,
  editTriggerOpSchema,
  editNumber,
} from "@/lib/agent/triggers/schema";
import {
  loadLevelSources,
  resolveThesisLadder,
} from "@/lib/agent/triggers/load-levels";
import type { Trigger } from "@/lib/agent/triggers/types";
import { actionProblem, conditionsOf, readsThePosition, sentenceOf, shapeOf, type When } from "@/lib/agent/triggers/condition";
import type { ResolvedTrigger } from "@/lib/agent/triggers/levels";
import { getSetup, isNamedSetup, triggersReadEventDate } from "@/lib/agent/knowledge/setups";
import { holdingLineOps, holdingLinesNeedTheChart, holdingLinesOff, playbookSwitchLine, stockPlaybookText } from "@/lib/agent/knowledge/playbooks";
import { isCloseSaleLine } from "@/lib/agent/triggers/condition/slot";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { loadPlaybook } from "@/lib/agent/knowledge/load-playbook";
import {
  acceptedOps,
  applyTriggerOps,
  checkLadder,
  collision,
  describeTrigger,
  type TriggerOp,
  type TriggerOpResult,
} from "@/lib/agent/triggers/ops";
import { isPlanLevel, isPlanLevelOnList, levelSlotOf, typedPriceOf } from "@/lib/agent/triggers/price-levels";
import {
  writeThesisUpdate,
  diffThesisFields,
  compactFieldChanges,
  type ThesisFieldChanges,
  type ThesisUpdateType,
} from "@/lib/agent/thesis-updates";
import { getStockQuote } from "@/lib/actions/finnhub.actions";
import { isUnresearchedSeed } from "@/lib/agent/thesis-direction";
import {
  checkStatusTransition,
  checkTerminateWithoutClose,
  checkWatchingOptOut,
  needsPairedCloseCheck,
} from "@/lib/agent/thesis-transitions";
import { isYourEdit } from "@/components/agent/sheets/thesis-timeline-utils";
import { claimNamesOldLevel } from "@/lib/agent/tools/claim-names-level";
import { ruleOnTheLine } from "@/lib/agent/thesis-updates";
import { ANALYST_STOPPED_WATCHING, WatchKept, cancelWorkingBuys, endTheWatchsBuys, endWatch } from "@/lib/proposals/watch-ends";
import { saveTriggers, type TriggerWriter } from "@/lib/agent/triggers/save";
import { openFires } from "@/lib/agent/stock-context";
import { ACTIVITY_LINES } from "@/lib/agent/stock-context-for";
import { reviewDue } from "@/lib/agent/needs-action";
import { NO_NOTE } from "@/lib/agent/no-note";
import { kpiChanges, unexplainedKpiText } from "@/lib/agent/thesis-research/kpi-changes";
import { resolveTriggerId, shortIds } from "@/lib/agent/triggers/short-id";
// The fields update_thesis shares with record_thesis and submit_thesis are defined once (thesis-fields.ts).
const F = thesisFields();

/** What change_status does, worded once. */
const STATUS_RETIRE =
  "ARCHIVED = drop the stock for good; it retires (reason DROPPED). To stop paying for a stock and keep watching it, keep it WATCHING and remove its buy and its Stop watching line by id instead, when it has them. ";
const STATUS_WATCH = "WATCHING = put a stock you sold back on watch (or opt out of re-entering a promoted one). ";
const STATUS_OWNED = "Holding and sold are not set here: place_trade and sell flip them when the order fills.";

const updateSchema = z.object({
  thesis_id: z.string().describe("Thesis id to update."),
  rationale: z
    .string()
    .min(10)
    .describe(
      "Required. The note the owner reads on the stock's page and on its Activity (every update writes one line), and, after a trade you proposed this run, the proposal's reason on the card and in the approval email: what happened to the company and the stock and why, whether it touches the reason we own it, then what you proposed or did and what it means for the position. Write it by How you write.",
    ),
  trigger_id: z
    .string()
    .optional()
    .describe(
      "If this update was prompted by a trigger firing, the id of that trigger. Optional.",
    ),
  price_at_time: F.live_price.optional(),
  core_belief: F.core_belief.optional(),
  kpis: F.kpis.optional(),
  kpis_struck: F.kpis_struck.optional(),
  setup_id: F.setup_id_or_none.optional(),
  outlook: F.outlook.optional(),
  opinion: F.opinion.optional(),
  conviction: F.conviction.optional(),
  conviction_rationale: F.conviction_rationale.optional(),
  direction: F.direction.optional(),
  catalyst_date: F.catalyst_date.nullable().optional(),

  // ── Trigger ops (DAV-242) — one trigger at a time, never a whole list ──
  add_triggers: triggersInputArraySchema.optional().describe(TRIGGER_EDITS.add),
  edit_triggers: z.array(editTriggerOpSchema).optional().describe(TRIGGER_EDITS.edit),
  remove_trigger_ids: z.array(z.string()).optional().describe(TRIGGER_EDITS.remove),
  // The Writer's save fills this (writerPlaybookWrites); no agent sends it, so no agent rule gates the removal.
  playbook_off_ids: z.array(z.string()).optional().describe("The old playbook's watch triggers, by id, that come off when the stock's playbook changes."),
  company: F.company.optional(),
  bull_case: F.bull_case.optional(),
  bear_case: F.bear_case.optional(),

  // ── Status transitions (deliberate) ───────────────────────────────────
  // PROMOTED is intentionally excluded — only the promote-analyst action
  // sets it. Setting it here will fail Zod parse before this runs.
  change_status: z
    // P1-24 contract: the tool-owned account facts (HOLDING on a buy fill,
    // RETIRED-SOLD on a sell fill) are no longer accepted here — they were
    // the legacy ACTIVE/CLOSED verbs, removed from this enum. ARCHIVED is
    // stop_watching's verb; the handler stores status=RETIRED with reason
    // DROPPED. (INVALIDATED left on 2026-12-03: no caller sent it. Old rows
    // keep retiredReason INVALIDATED and their INVALIDATED history lines.)
    .enum(["ARCHIVED", "WATCHING"])
    .optional()
    .describe(`${STATUS_RETIRE}${STATUS_WATCH}${STATUS_OWNED} A researched decline is direction: "PASS".`),

  // ── The review's verdict, and the line it answers: on the audit row only ──
  verdict: F.verdict.optional(),
  answers_update_id: F.answers_update_id.optional(),
});

/** The review's fields: the morning run's, the trigger run's and the chat's, never the writer's. */
const THE_REVIEW = { verdict: true, answers_update_id: true } as const;

type UpdatePatch = Partial<{
  setupId: string | null;
  // P1-24: `LONG | SHORT | null` only. A PASS patch writes `null` here and
  // carries the pass fact on status=PASSED (the column no longer stores
  // 'PASS' or 'PENDING').
  direction: string | null;
  // PR-9 flat schema: legacy plain-string columns (reasoningSummary,
  // thesisBullets, riskFlags) replaced by JSONB section columns. Per the
  // single-shot cutover, the writer no longer surfaces the old fields.
  company: string;
  bullCase: object;
  bearCase: object;
  researchUpdatedAt: Date;
  coreBelief: string | null;
  kpis: string[];
  outlook: string | null;
  outlookReason: string | null;
  conviction: string | null;
  convictionRationale: string | null;
  catalystDate: Date | null;
  lastReviewedAt: Date | null;
  triggers: object;
  status: string;
  retiredReason: string | null;
  invalidatedAt: Date;
  invalidReason: string;
  closedAt: Date | null;
  closeReason: string | null;
  promotedAt: Date | null;
}>;

/**
 * A refused call writes nothing, so no trigger change landed — every op says
 * so. Returning the per-op results unchanged told the VST analyst "Removed:
 * buy above $165, ok" on a refused call; it believed the buy was gone, removed
 * the floor and target instead, and left the buy it meant to delete (DAV-258).
 */
export function notApplied(results: TriggerOpResult[], error: string): TriggerOpResult[] {
  const reason = `Not applied — the whole update was refused (${error}).`;
  return results.map((r) => (r.ok ? { ...r, ok: false, reason } : r));
}

/** The call with each trigger it names by its full id: a short id (short-id.ts) resolved among `ids`, the stock's triggers and the rules it inherits. Pure. */
export function withFullTriggerIds<A extends Pick<UpdateArgs, "edit_triggers" | "remove_trigger_ids" | "playbook_off_ids" | "trigger_id">, E extends { removeReasons?: Record<string, string> }>(
  args: A,
  extra: E,
  ids: string[],
): { args: A; extra: E } {
  const full = (ref: string) => resolveTriggerId(ref, ids);
  return {
    args: {
      ...args,
      ...(args.edit_triggers ? { edit_triggers: args.edit_triggers.map((e) => ({ ...e, id: full(e.id) })) } : {}),
      ...(args.remove_trigger_ids ? { remove_trigger_ids: args.remove_trigger_ids.map(full) } : {}),
      ...(args.playbook_off_ids ? { playbook_off_ids: args.playbook_off_ids.map(full) } : {}),
      ...(args.trigger_id ? { trigger_id: full(args.trigger_id) } : {}),
    },
    extra: extra.removeReasons ? { ...extra, removeReasons: Object.fromEntries(Object.entries(extra.removeReasons).map(([k, v]) => [full(k), v])) } : extra,
  };
}

/**
 * The exact call that takes a stock's price lines off. VST 09-11: the analyst
 * removed only the buy, the half-buy rule refused it, and the message said
 * "remove the floor and target triggers" without saying which — so it
 * guessed. Every buy, sale and upside review at a price on the stored list,
 * by id, removed together, is a call that lands.
 */
export function setDownInstruction(stored: Trigger[], direction: string | null): string {
  // A wake (a review with no buy behind it) stays.
  const levels = stored.filter((t) => isPlanLevelOnList(t, stored, direction));
  if (levels.length === 0) return "";
  const short = shortIds(stored.map((t) => t.id));
  const ids = levels.map((t) => `"${short.get(t.id) ?? t.id}"`).join(", ");
  const words = levels.map((t) => describeTrigger(t)).join(", ");
  return `To take them all off, remove them in one call, by these ids: [${ids}] (${words}).`;
}

/**
 * What a check-only call (`ctx.dryRun`) returns when the save would land.
 * Carries the per-op results, refusals included: a save lands the rest of
 * the call when one trigger edit is refused, so "it saved" alone would hide
 * an edit the writer meant to make. The writer's check reads these.
 */
function dryRunPassed(ticker: string, triggerOps: TriggerOpResult[], refusedFields: RefusedField[], kpiData: Record<string, unknown> = {}) {
  return {
    summary: `Check only: the update on $${ticker} would save.`,
    data: { ok: true, dry_run: true, trigger_ops: triggerOps, ...(refusedFields.length ? { refused_fields: forAgent(refusedFields) } : {}), ...kpiData },
    sources: [],
  };
}

/** The morning run's door: its save has no price field; it reads the quote. */
const isMorningRun = (ctx: { runMode?: string }) => ctx.runMode === "MORNING_PLAN";

/**
 * The rule this save's line answers, kept on the line as it stands now
 * (ruleOnTheLine, so the line's title holds after the rule changes): the
 * trigger the call names, found on the stock's own list or among the rules
 * it inherits. The morning run's save with none named links the note to
 * what asked for it: the one fire open on the stock, or the review clock
 * when the review was due; several open fires leave it blank rather than
 * guess, and a terminal save (a retirement, a pass) names nothing.
 * (2026-11-03: 86 of 371 fires in 45 days were answered by a line with no
 * id, nearly all the morning run's, and every clock review was.) A lookup
 * that fails links nothing, as before.
 */
type LadderRow = { id: string; triggers: unknown; triggerState: unknown; status: string; researchRun: { agentConfigId: string | null } | null };

/** The stock's triggers with the rules it inherits from its analyst and the account, as the trigger check reads them. */
async function stockLadder(existing: LadderRow): Promise<Trigger[]> {
  const analystId = existing.researchRun?.agentConfigId ?? null;
  const sources = analystId ? (await loadLevelSources([analystId])).get(analystId) : undefined;
  return resolveThesisLadder(
    { triggers: existing.triggers, triggerState: existing.triggerState, status: existing.status },
    sources,
    `thesis=${existing.id}`,
  ) as Trigger[];
}

async function ruleAnswered(
  existing: LadderRow & { lastReviewedAt: Date | null; createdAt: Date },
  ctx: { runMode?: string },
  named: string | undefined,
  terminal: boolean,
): Promise<{ triggerId?: string; triggerAction?: string; triggerCondition?: unknown }> {
  let resolved: Trigger[] | null = null;
  const ladder = async (): Promise<Trigger[]> => (resolved ??= await stockLadder(existing));
  let id = named;
  try {
    if (!id && isMorningRun(ctx) && !terminal) {
      const rows = await prisma.thesisUpdate.findMany({
        where: { thesisId: existing.id },
        orderBy: { timestamp: "desc" },
        take: ACTIVITY_LINES,
        select: { id: true, type: true, timestamp: true, triggerId: true, summary: true, rationale: true, fieldChanges: true, runId: true, priceAtTime: true },
      });
      const fires = openFires(rows);
      if (fires.length === 1) id = fires[0].triggerId;
      else if (fires.length === 0) id = reviewDue({ triggers: await ladder(), lastReviewedAt: existing.lastReviewedAt, createdAt: existing.createdAt }, new Date())?.triggerId;
    }
    if (!id) return {};
    return { triggerId: id, ...ruleOnTheLine((await ladder()).find((t) => t.id === id)) };
  } catch (err) {
    console.warn(`[update_thesis] the line's rule could not be read for ${existing.id}:`, err);
    return id ? { triggerId: id } : {};
  }
}


/** What the save takes: the Writer's fields, the note optional (edit_triggers and the status doors write none). */
type UpdateArgs = Omit<z.infer<typeof updateSchema>, "rationale"> & { rationale?: string };
/**
 * A field the save could not apply: named, with the one thing to change. The
 * rest of the call lands. `why` is the short form the Activity chip shows and
 * `to` the value asked for; both stay on the audit row, not in the reply.
 */
export type RefusedField = { field: string; reason: string; why: string; to?: string | number };
const forAgent = (r: RefusedField[]) => r.map(({ field, reason }) => ({ field, reason }));

/** A status door's reply names a refused status change after the door (stop_watching, watch_again), the field its caller knows. */
export function inOwnWords<T extends { data: unknown }>(saved: T, door: string): T {
  const data = saved.data as { refused_fields?: Array<{ field: string; reason: string }> };
  if (!data?.refused_fields) return saved;
  return { ...saved, data: { ...data, refused_fields: data.refused_fields.map((r) => (r.field === "change_status" ? { ...r, field: door } : r)) } };
}

/** Each field update_thesis compares with the stored row, and the column that stores it. */
const FIELD_COLUMNS: Array<[keyof UpdateArgs, string]> = [
  ["direction", "direction"], ["core_belief", "coreBelief"], ["company", "company"], ["kpis", "kpis"],
  ["outlook", "outlook"], ["opinion", "outlookReason"], ["conviction", "conviction"],
  ["conviction_rationale", "convictionRationale"], ["setup_id", "setupId"],
  ["bull_case", "bullCase"], ["bear_case", "bearCase"],
];
/** Every field a hand edit can have set, with its column (the fields compared above). */
const HAND_FIELDS: Array<[keyof UpdateArgs, string]> = [...FIELD_COLUMNS, ["catalyst_date", "catalystDate"]];

/**
 * The principal's edit wins. A field or trigger the principal set by hand
 * after this run began (the trigger popover marks its audit row) is not
 * changed by the run: the run read the stock before the edit, so what it
 * sends is older than what is there. Read from the audit table, so the agent
 * carries nothing. The chat is the principal's own door and is not checked.
 * A lookup that fails checks nothing, as before.
 */
async function handEditsSince(thesisId: string, ctx: { runId?: string | null; runMode?: string }) {
  if (!ctx.runId || ctx.runMode === "PRINCIPAL_CHAT") return null;
  try {
    const run = await prisma.researchRun.findUnique({ where: { id: ctx.runId }, select: { startedAt: true } });
    if (!run) return null;
    const rows = (
      await prisma.thesisUpdate.findMany({
        where: { thesisId, timestamp: { gte: run.startedAt } },
        select: { timestamp: true, fieldChanges: true, rationale: true },
        orderBy: { timestamp: "desc" },
      })
    ).filter(isYourEdit);
    if (rows.length === 0) return null;
    const keys = new Set<string>();
    const triggerIds = new Set<string>();
    for (const r of rows) {
      const fc = (r.fieldChanges ?? {}) as Record<string, { to?: unknown }>;
      for (const k of Object.keys(fc)) keys.add(k);
      for (const o of Array.isArray(fc.triggerOps?.to) ? (fc.triggerOps.to as Array<{ id?: unknown }>) : []) {
        if (typeof o?.id === "string") triggerIds.add(o.id);
      }
    }
    return { at: rows[0].timestamp, keys, triggerIds };
  } catch {
    return null;
  }
}

/** Two values compared the way an echo comes back: text trimmed, lists item by item, objects key by key. */
function sameValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown =>
    typeof v === "string"
      ? v.trim()
      : Array.isArray(v)
        ? v.map(norm)
        : v instanceof Date
          ? v.getTime()
          : v && typeof v === "object"
            ? Object.fromEntries(
                Object.entries(v)
                  .filter(([, x]) => x !== undefined)
                  .sort(([x], [y]) => (x < y ? -1 : 1))
                  .map(([k, x]) => [k, norm(x)]),
              )
            : (v ?? null);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * A save is a patch. An agent shown the thesis often sends parts of it back:
 * ASML 2026-10-07 copied the entry, direction and horizon from the trigger
 * prompt's THESIS block into its close-out, each was read as a change, and
 * the run was refused eleven times. A field equal to what is stored changes
 * nothing, so it is dropped here, before any rule reads it, and the audit
 * row records only what moved. A seed's commitment states its whole view and
 * is checked as sent.
 */
export function dropUnchanged(
  args: UpdateArgs,
  row: Record<string, unknown> & { direction: string | null },
): UpdateArgs {
  if (isUnresearchedSeed(row.direction) && args.direction) return args;
  const out: Record<string, unknown> = { ...args };
  for (const [k, col] of FIELD_COLUMNS) if (out[k] !== undefined && sameValue(out[k], row[col])) out[k] = undefined;
  if (out.catalyst_date !== undefined && sameValue(out.catalyst_date ? new Date(String(out.catalyst_date)) : null, row.catalystDate ?? null)) {
    out.catalyst_date = undefined;
  }
  return out as UpdateArgs;
}

export const updateThesis = defineTool({
  // No agent is given it (2026-11-18): code runs it as the Writer's save (run-thesis-writer.ts).
  // An agent's edits are each their own tool: edit_triggers, write_note, set_conviction, set_catalyst_date, stop_watching, watch_again.
  description: "The Writer's save on a thesis it refreshes.",
  schema: updateSchema.omit(THE_REVIEW),
  ui: "thesis-card" as const,
  gateLog: "update_thesis",

  progressLabel: (args) => {
    if (args.change_status === "ARCHIVED") return `Archiving thesis ${args.thesis_id.slice(-8)}`;
    return `Updating thesis ${args.thesis_id.slice(-8)}`;
  },

  execute: (args, ctx) => saveThesis(args, ctx),
});

/**
 * The save every thesis tool goes through (update_thesis, edit_triggers, write_note,
 * stop_watching, watch_again, and the Writer's save): one place for every rule.
 */
/**
 * What write_note's answer says was saved (expert review 4.3-2): the note, its verdict, and conviction and
 * outlook, moved or kept. NVDA, Dec 4: a note with verdict WEAKER came back "Reviewed NVDA thesis: no changes."
 * ("Note saved on NVDA: verdict WEAKER; conviction stays medium; outlook bullish to neutral.")
 */
export function noteSavedLine(o: {
  ticker: string;
  verdict?: string;
  conviction: { from?: string | null; to?: string | null };
  outlook: { from?: string | null; to?: string | null };
}): string {
  const word = (v: string | null | undefined) => (v ? v.toLowerCase() : null);
  const said = (name: string, from: string | null, to: string | null) =>
    to && to !== from ? `${name} ${from ?? "none"} to ${to}` : o.verdict && from ? `${name} stays ${from}` : null;
  const parts = [
    o.verdict ? `verdict ${o.verdict}` : null,
    said("conviction", word(o.conviction.from), word(o.conviction.to)),
    said("outlook", word(o.outlook.from), word(o.outlook.to)),
  ].filter(Boolean);
  return `Note saved on ${o.ticker}${parts.length ? `: ${parts.join("; ")}` : ""}.`;
}

export async function saveThesis(
  args: UpdateArgs,
  ctx: ToolContext,
  extra: {
    removeReasons?: Record<string, string>;
    /** write_note's: the answer says what was saved (noteSavedLine). */
    noteAnswer?: boolean;
    /**
     * edit_triggers' move on a watch (watchMoveWrites): the old playbook's lines it takes off (sent as
     * playbook_off_ids), for the one Activity line, and each of the new one's it didn't write, with why.
     */
    watchMove?: { off: string[]; notWritten: string[] };
  } = {},
) {
  // Resolve priceAtTime defensively. The agent SHOULD pass price_at_time
  // (it just called get_stocks on this ticker). When it forgets, we
  // fall back to a fresh live quote so the timeline row never has a
  // null price for an active update. Cheap (one HTTP call, 30s cache);
  // worth it for the timeline integrity.
  let resolvedPriceAtTime: number | null = args.price_at_time ?? null;

  // Load + scope check. A thesis must belong to an analyst's user;
  // updating someone else's thesis would be a security hole.
  const existing = await prisma.thesis.findUnique({
    where: { id: args.thesis_id },
    select: {
      id: true,
      userId: true,
      ticker: true,
      status: true,
      // Diffed by the fieldChanges builder — a terminal transition writes
      // retiredReason, and the audit row should carry the from/to.
      retiredReason: true,
      // direction is read by the shape gate below.
      direction: true,
      researchRun: { select: { agentConfigId: true } },
      bullCase: true,
      bearCase: true,
      company: true,
      coreBelief: true,
      kpis: true,
      outlook: true,
      outlookReason: true,
      conviction: true,
      convictionRationale: true,
      setupId: true,
      catalystDate: true,
      triggers: true,
      // Per-thesis fire state for inherited rungs — read so a rung
      // dropped as redundant can hand its fire stamp over.
      triggerState: true,
      // The review clock's due date, for the line's link to the clock (ruleAnswered).
      lastReviewedAt: true,
      createdAt: true,
    },
  });

  if (!existing) {
    return {
      summary: `Thesis ${args.thesis_id} not found.`,
      data: { ok: false, error: "not_found" },
      sources: [],
    };
  }
  if (existing.userId !== ctx.userId) {
    return {
      summary: `Thesis ${args.thesis_id} does not belong to this user.`,
      data: { ok: false, error: "scope_mismatch" },
      sources: [],
    };
  }
  // The Master Chat edits for the thesis's own analyst, under its rules (analyst-scope.ts).
  ctx = await forTheStock(ctx, analystOf(existing, ctx.analystId));
  // A trigger named by its short id (short-id.ts) is its full id from here on: the owner's-edit check, a removal's
  // reason, the fired trigger's price and the Activity row all match it. Read over the stock's triggers and the rules
  // it inherits together, as applyTriggerOps reads them; the rules are loaded only when a reference isn't a full id.
  {
    const own = (parseTriggersResilient(existing.triggers).triggers as Trigger[]).map((t) => t.id);
    const refs = [...(args.edit_triggers ?? []).map((e) => e.id), ...(args.remove_trigger_ids ?? []), ...(args.playbook_off_ids ?? []), ...(args.trigger_id ? [args.trigger_id] : [])];
    const ids = refs.every((r) => own.includes(r)) ? own : [...new Set([...own, ...(await stockLadder(existing).catch(() => [])).map((t) => t.id)])];
    ({ args, extra } = withFullTriggerIds(args, extra, ids));
  }
  // A save is a patch: what equals the stored row is dropped before any
  // rule reads it (dropUnchanged). A field that can't be applied is
  // refused by itself, named in `refused_fields` with the one thing to
  // change, and the rest of the call lands, as a refused trigger edit
  // always has. Only a call where nothing can land is refused whole. On
  // 2026-10-07 and 10-08 two trigger runs restated fields of a LONG
  // holding in every close-out call; each was refused until the run ran out.
  const sent = args;
  args = dropUnchanged(args, existing);
  const refusedFields: RefusedField[] = [];
  const refuseField = (field: keyof UpdateArgs, reason: string, why: string) => {
    const to = args[field];
    refusedFields.push({ field, reason, why, ...(typeof to === "string" || typeof to === "number" ? { to } : {}) });
    args = { ...args, [field]: undefined };
  };
  const opResults: TriggerOpResult[] = [];
  // A playbook template the setup path left out, and why (lib/agent/knowledge/playbooks.ts).
  const playbookNotes: Array<{ op: string; id: string; text: string }> = [];
  // What the saved triggers mean, one sentence each in the reply: a level this
  // call moves while the claim still names the old number (claim-names-level.ts),
  // a holding left with no sale while the owner's "A holding must carry a sale" is off.
  const claimNotes: string[] = [];
  // A holding's playbook switch, in one line for the reply and the stock's Activity.
  let switchNote: string | null = null;
  // The new playbook as a stock we hold reads it, on a switch (below): the reply's `playbook`.
  let switchedTo: string | null = null;
  let stillPromoted = false;

  // The verdict and the line it answers go on this call's audit row; a wrong word or id comes back by name.
  const verdict = args.verdict?.trim().toUpperCase() || undefined;
  if (verdict && !(VERDICTS as readonly string[]).includes(verdict)) {
    refuseField("verdict", `"${args.verdict}" is not a verdict: send STRONGER, UNCHANGED, WEAKER or BROKEN.`, "not one of the four verdicts");
  }
  const answers = args.answers_update_id?.trim() || undefined;
  if (answers && !(await prisma.thesisUpdate.findFirst({ where: { id: answers, thesisId: existing.id }, select: { id: true } }))) {
    refuseField("answers_update_id", `No Activity line ${answers} on ${existing.ticker}: send the [id …] at the end of the Activity line this note answers (a note or a report), never a trigger's id.`, "no such line on this stock");
  }
  const review = {
    verdict: args.verdict !== undefined ? verdict : undefined,
    answersUpdateId: args.answers_update_id !== undefined ? answers : undefined,
  };

  // The principal's edit wins (handEditsSince). Looked up only when the
  // call still changes something.
  const asksAChange =
    HAND_FIELDS.some(([k]) => args[k] !== undefined) ||
    !!(args.edit_triggers?.length || args.remove_trigger_ids?.length || args.playbook_off_ids?.length || args.add_triggers?.length);
  const hand = asksAChange ? await handEditsSince(existing.id, ctx) : null;
  if (hand) {
    const at = hand.at.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    const reason = `You set this by hand at ${at} ET; not changed.`;
    const why = `you set it by hand at ${at}`;
    const stored = parseTriggersResilient(existing.triggers).triggers as Trigger[];
    const touched = (id?: string) => !!id && hand.triggerIds.has(id);
    for (const [k, col] of HAND_FIELDS) {
      if (args[k] !== undefined && hand.keys.has(col)) refuseField(k, reason, why);
    }
    const hit = (t: unknown) => touched(collision(stored, t as Trigger, existing.direction)?.id);
    const refusedOps = [
      ...(args.edit_triggers ?? []).filter((e) => touched(e.id)).map((e) => ({ op: "edit" as const, id: e.id })),
      ...[...(args.remove_trigger_ids ?? []), ...(args.playbook_off_ids ?? [])].filter(touched).map((id) => ({ op: "remove" as const, id })),
      ...(args.add_triggers ?? []).filter(hit).map((t) => ({ op: "edit" as const, id: collision(stored, t as Trigger, existing.direction)!.id })),
    ];
    if (refusedOps.length > 0) {
      opResults.push(...refusedOps.map((o) => ({ ...o, ok: false, text: `${o.op === "remove" ? "Remove" : "Edit"} trigger ${o.id}`, reason })));
      refusedFields.push({ field: "triggers", reason, why });
      args = {
        ...args,
        edit_triggers: args.edit_triggers?.filter((e) => !touched(e.id)),
        remove_trigger_ids: args.remove_trigger_ids?.filter((id) => !touched(id)),
        playbook_off_ids: args.playbook_off_ids?.filter((id) => !touched(id)),
        add_triggers: args.add_triggers?.filter((t) => !hit(t)),
      };
    }
  }

  // priceAtTime fallback: agent didn't pass one → fetch a fresh quote
  // for this ticker. Failure is non-fatal; just leaves it null.
  if (resolvedPriceAtTime == null) {
    try {
      const quote = await getStockQuote(existing.ticker);
      if (quote && Number.isFinite(quote.c) && quote.c > 0) {
        resolvedPriceAtTime = quote.c;
      }
    } catch {
      /* handled below when the call needs a price */
    }
  }
  // Then the price that fired the trigger this call answers: the
  // evaluator stamps it on the fire's row. The trigger run's save has no
  // price field, so this is its fallback when the quote fails.
  if (resolvedPriceAtTime == null && args.trigger_id) {
    const fire = await prisma.thesisUpdate
      .findFirst({
        where: { thesisId: existing.id, type: "TRIGGER_FIRED", triggerId: args.trigger_id },
        orderBy: { timestamp: "desc" },
        select: { priceAtTime: true },
      })
      .catch(() => null);
    if (fire?.priceAtTime != null && Number(fire.priceAtTime) > 0) resolvedPriceAtTime = Number(fire.priceAtTime);
  }
  if (
    ctx.analystId &&
    existing.researchRun?.agentConfigId &&
    existing.researchRun.agentConfigId !== ctx.analystId
  ) {
    return {
      summary: `Thesis ${args.thesis_id} belongs to a different analyst.`,
      data: { ok: false, error: "analyst_mismatch" },
      sources: [],
    };
  }

  // ── Status-transition law (DAV-210) ──────────────────────────────────
  // Terminal rows, the PROMOTED state machine, and the writer role gate —
  // one readable table in lib/agent/thesis-transitions.ts. Codes and
  // messages are byte-identical to the inline blocks this replaced; the
  // incident history (AVGO/MRVL/TSM writer flips, the CRWD/CEG burn)
  // moved with the rules.
  let transitionInput = {
    thesisId: args.thesis_id,
    ticker: existing.ticker,
    currentStatus: existing.status,
    // A sold thesis may come back to watch (DAV-240); a dropped or
    // invalidated one may not.
    retiredReason: existing.retiredReason ?? null,
    changeStatus: args.change_status,
    runMode: ctx.runMode,
  };
  {
    let violation = checkStatusTransition(transitionInput);
    // A status verb that can't apply (the writer's on a promoted stock, a
    // kill on one) is refused by itself.
    if (violation && violation.data.error !== "terminal_status" && violation.data.error !== "promoted_thesis_requires_resolution") {
      refuseField(
        "change_status",
        String(violation.data.message ?? violation.summary),
        violation.data.error === "thesis_writer_cannot_change_promoted_status" ? "the writer doesn't change status" : "a promoted stock goes back to watching first",
      );
      transitionInput = { ...transitionInput, changeStatus: undefined };
      violation = checkStatusTransition(transitionInput);
    }
    // History takes no edit: nothing in the call can land.
    if (violation?.data.error === "terminal_status") {
      return {
        summary: violation.summary,
        data: { ok: false, ...violation.data },
        sources: [],
      };
    }
    // A note on a promoted stock lands and leaves it promoted: the flag
    // lists it again every day, so refusing the note only made runs retry.
    stillPromoted = violation?.data.error === "promoted_thesis_requires_resolution";
  }

  // ── HOLDING / retired-sold are tool-owned (P1-25 / P1-24) ─────────────
  // The legacy ACTIVE/CLOSED change_status verbs were removed from this
  // tool's input enum: WATCHING→HOLDING and HOLDING→retired-sold are facts
  // about the Alpaca account, set ONLY by the execution/approval layer when
  // a real fill lands (place_trade inline + promoteThesisOnApproval;
  // close_position / closeThesisOnApproval). The agent that tried to set
  // them here is what stranded SNOW: on a proposal path it flipped
  // WATCHING→ACTIVE before approval, and reject/expire never reverted it →
  // orphan thesis with no position. Now Zod rejects those verbs outright at
  // parse time; the agent expresses INTENT (place_trade / close_position)
  // and the tool projects the status.

  // ── Position-thesis pairing guard ─────────────────────────────────────
  // Terminating an ACTIVE thesis without closing its position creates a
  // zombie position: the position stays OPEN but the live thesis backing
  // it is terminal. Three observed cases:
  //   - 2026-05-13 Secular Theme / GOOGL → INVALIDATED without close
  //   - 2026-05-14 Earnings Drift / TSM → INVALIDATED without close
  //   - 2026-05-14 Catalyst Event Raider / AMZN → ARCHIVED without close (F2 gap)
  //
  // ARCHIVED on a HOLDING-with-position is the same zombie pattern (the
  // INVALIDATED verb is gone). Refuse it unless a close_position fired on
  // the same ticker in this run.
  //
  // Carve-outs:
  //   - WATCHING thesis being terminated (no position by definition) — pass.
  //   - The thesis is already terminal (handled by the terminal guard above).
  // (P1-24: the legacy `change_status='CLOSED'` verb is gone — exiting a held
  // name is close_position, which flips the thesis to RETIRED-sold itself.
  // The agent can no longer retire a held name without that paired close.)
  if (needsPairedCloseCheck(transitionInput) && ctx.analystId) {
    const openPosition = await prisma.position.findFirst({
      where: {
        analystId: ctx.analystId,
        symbol: existing.ticker,
        status: "OPEN",
      },
      select: { id: true, direction: true, quantity: true },
    });
    // Did close_position fire on this ticker in THIS run? If so, the
    // pair is intact — let the terminal transition through.
    const closeInRun =
      openPosition && ctx.runId
        ? await prisma.thesisUpdate.findFirst({
            where: {
              runId: ctx.runId,
              type: "CLOSED",
              thesis: { ticker: existing.ticker },
            },
            select: { id: true },
          })
        : null;
    const violation = checkTerminateWithoutClose(transitionInput, {
      openPosition,
      closedThisRun: closeInRun != null,
    });
    if (violation) {
      refuseField("change_status", String(violation.data.message ?? violation.summary), "the position is still open");
      transitionInput = { ...transitionInput, changeStatus: undefined };
    }
  }

  // ── Unresearched-seed-must-commit guard ──────────────────────────────
  // 2026-05-14: observed the agent calling update_thesis on seed theses
  // with reasoning/bullets set but NO `direction` arg. The call succeeded
  // (patch was non-empty so the empty-patch auto-bump didn't fire), the
  // agent pushed the review clock forward 30 days, and the seed got
  // buried for a month with no commitment. F1 in the V2 prompt tells the
  // agent to commit; this gate ENFORCES it tool-side.
  //
  // Rule: any update_thesis call on an unresearched seed MUST include
  // `direction`. The seed is "awaiting first research" — there's nothing
  // to refine until the agent commits to a view. Refining the seed's
  // reasoning/bullets without committing is the wrong shape regardless
  // of how good the rationale is.
  //
  // P1-24 B4: a seed is direction=null (new) or 'PENDING' (legacy) — the
  // isUnresearchedSeed helper catches both during the dual-read window.
  //
  // DAV-209: direction-null also covers "looked, no view yet, keeping the
  // name in view." That is a finished decision, not an unresearched seed,
  // and its wake triggers must stay editable without forcing a direction
  // commitment. The derived discriminator: such a row carries ≥1
  // AGENT-authored trigger; a seed carries none (zero triggers, or only a
  // DEFAULT-source clock).
  const existingRowTriggers: Trigger[] = Array.isArray(existing.triggers)
    ? (existing.triggers as unknown as Trigger[])
    : [];
  const isSoftWatchRow =
    isUnresearchedSeed(existing.direction) &&
    existingRowTriggers.some((t) => t.source === "AGENT");
  if (
    isUnresearchedSeed(existing.direction) &&
    !isSoftWatchRow &&
    !args.direction
  ) {
    // The same gate for every door; the words name only what the door has.
    // No agent's door carries the belief or a direction (2026-11-18): a seed's
    // claim is the writer's, so an agent's answer is a dispatch.
    const anAgent = ctx.runMode !== "THESIS_WRITER";
    const message = anAgent
      ? `$${existing.ticker} has no view yet, and a seed's claim is the writer's: dispatch_thesis_research on $${existing.ticker}, ` +
        `then wait_for_thesis_refresh on the child run. The writer writes the belief and the triggers and commits the view (LONG, SHORT or PASS); ` +
        `then decide what you still owe the stock. Left alone, the seed is asked again on its clock.`
      : `$${existing.ticker} is an unresearched seed awaiting first research. update_thesis calls on seed theses MUST include \`direction\` to commit to a view. ` +
        `Three legal commitments:\n` +
        `  • \`direction: "LONG"\` + a next action (a buy, action ENTER, or a review, action REVIEW, that can lead to one) on the stock or in add_triggers, and a Stop watching line (action STOP_WATCHING, "Stop watching if below $X") if its playbook has one, + core_belief + kpis (≥2) + rationale — bullish, stays WATCHING.\n` +
        `  • \`direction: "SHORT"\` + same structural fields — bearish, stays WATCHING.\n` +
        `  • \`direction: "PASS"\` + kpis (≥1: what would change your mind) + rationale — researched, declined. Auto-flips to PASSED.\n` +
        `Refining a PENDING's reasoning/bullets without committing direction buries it on the watchlist and surfaces it again later with no progress. That's a soft fail dressed up as a review. Decide and commit.`;
    return {
      summary: anAgent
        ? `$${existing.ticker} has no view yet — its claim is the writer's: dispatch_thesis_research, then wait_for_thesis_refresh.`
        : `Thesis ${args.thesis_id} is an unresearched seed — update_thesis must include direction.`,
      data: {
        ok: false,
        error: "pending_update_without_direction",
        current_direction: existing.direction,
        ticker: existing.ticker,
        message,
      },
      sources: [],
    };
  }

  // ── Unresearched-seed-promotion direction guard ──────────────────────
  // The only legal direction change is OUT of an unresearched seed
  // (user/builder/editor seed → agent committed to a view). Direction
  // flips on committed (LONG ↔ SHORT) theses go through record_thesis
  // with parent_thesis_id so the audit trail captures the chain.
  //
  // P1-24 B4: a seed is direction=null (new) or 'PENDING' (legacy).
  if (args.direction && !isUnresearchedSeed(existing.direction)) {
    // A refusal names only tools an agent has: none has record_thesis.
    const pass = args.direction === "PASS";
    refuseField(
      "direction",
      pass
        ? existing.status === "HOLDING"
          ? "A stock we hold isn't passed: selling it is sell."
          : "A thesis with a view isn't passed in place: stop_watching drops it."
        : "A flip is a new thesis; say so in your note.",
      pass ? (existing.status === "HOLDING" ? "we hold it" : "a thesis with a view isn't passed") : "a flip is a new thesis",
    );
  }
  if (args.direction) {
    // PENDING → LONG/SHORT: need full structural commitment.
    if (args.direction === "LONG" || args.direction === "SHORT") {
      const missing: string[] = [];
      // A watch needs a next action, not a buy price: a buy (ENTER) or a
      // review (REVIEW) that can lead to one, already on the stock or in this
      // call. A Stop watching line is optional (a playbook may start with
      // only a review: PEAD waits for the report). The buy may be a chart
      // condition. SMMT 2026-10-02: the buy was "closes above $17.10 and
      // above the 20-day" (an AND trigger); the old rule demanded a buy price
      // anyway, the chat sent $17.10 to satisfy it, and the stock got an
      // accidental copy of the buy it already had.
      const has = (action: string) =>
        existingRowTriggers.some((t) => t.action === action) || (args.add_triggers ?? []).some((t) => t.action === action);
      if (!has("ENTER") && !has("REVIEW")) {
        missing.push("a next action (a buy, action ENTER, or a review, action REVIEW, that can lead to one, in add_triggers; a Stop watching line is optional)");
      }
      if (!args.core_belief || args.core_belief.trim().length === 0) missing.push("core_belief");
      if (!args.kpis || args.kpis.filter((s) => s.trim().length > 0).length < 2) missing.push("kpis (≥2)");
      // Conviction Expression v4 — PENDING promotion requires the
      // same writer-side fields record_thesis would have required.
      if (!args.conviction) missing.push("conviction (HIGH/MEDIUM/LOW)");
      if (!args.conviction_rationale || args.conviction_rationale.trim().length === 0) missing.push("conviction_rationale");
      if (missing.length > 0) {
        return {
          summary: `Refused PENDING→${args.direction} promotion on $${existing.ticker} — missing structural fields.`,
          data: {
            ok: false,
            error: "pending_promotion_missing_fields",
            missing,
            message:
              `Promoting a PENDING thesis to ${args.direction} is a full commitment — you need every structural field that record_thesis would have required. Missing: ${missing.join(", ")}. Supply all of them in this call and the thesis flips PENDING → ${args.direction} WATCHING in place.`,
          },
          sources: [],
        };
      }
    }
    // PENDING → PASS: need flip-criteria.
    if (args.direction === "PASS") {
      const inv = args.kpis ?? [];
      if (inv.filter((s) => s.trim().length > 0).length < 1) {
        return {
          summary: `Refused PENDING→PASS on $${existing.ticker} — kpis required.`,
          data: {
            ok: false,
            error: "pending_pass_missing_invalidation",
            message:
              `Flipping PENDING to PASS still needs kpis (≥1): what would change your mind. PASS is institutional memory; the value of that memory is what would change the verdict.`,
          },
          sources: [],
        };
      }
    }
  }

  // A new conviction or outlook comes with its reason; without one the field
  // is refused and the rest lands. Read as sent, so a reason equal to the
  // stored one still counts as given. A seed's commitment is checked above.
  if (!isUnresearchedSeed(existing.direction)) {
    if (args.conviction !== undefined && !sent.conviction_rationale?.trim()) {
      refuseField("conviction", "Send conviction_rationale with it: a sentence or two on why you are this confident now, or the old reason stops matching.", "no reason given for the new conviction");
    }
    if (args.outlook !== undefined && !sent.opinion?.trim()) {
      refuseField("outlook", "Send the rewritten opinion with it: your view of the stock at today's price, which the new outlook changes.", "no opinion sent with the new outlook");
    }
  }

  // A terminal flip clears the triggers, so the price-shape rules below don't
  // apply to it. (PASS on a seed is terminal too — it lands PASSED.)
  const isTerminalTransition =
    args.change_status === "ARCHIVED" ||
    args.direction === "PASS";

  // The rule this line answers, kept on the line (named, or on the morning run the one open fire or the due clock).
  // Only a note answers a stock: a save without one (a trigger edit, a conviction, a watch change) links no fire or review (2026-11-18).
  const isNote = !!args.rationale?.trim();
  const answered = isNote ? await ruleAnswered(existing, ctx, args.trigger_id, isTerminalTransition) : {};

  // ── Trigger ops (DAV-242) ────────────────────────────────────────────
  // Every trigger change is an op: add, edit by id, remove by id. Zero
  // triggers is a legal state (DAV-209): a review-only update on a bare
  // thesis goes through untouched.
  const triggerOps: TriggerOp[] = [
    ...(args.add_triggers ?? []).map((t) => ({ op: "add" as const, trigger: t as Trigger })),
    ...(args.edit_triggers ?? []).map((e) => ({
      op: "edit" as const,
      id: e.id,
      ...editNumber(e),
      ...(e.condition !== undefined ? { predicate: e.condition as When } : {}),
      action: e.action,
      fireMode: e.fire_mode,
      rationale: e.rationale,
      close: e.close,
    })),
    ...[...(args.remove_trigger_ids ?? []), ...(args.playbook_off_ids ?? [])].map((id) => ({ op: "remove" as const, id })),
  ];
  const playbookOff = new Set(args.playbook_off_ids ?? []);

  // The levels above this thesis, resolved against an EMPTY thesis array
  // so we see them unmasked by the thesis's own triggers. Lazy: this is
  // the most-called tool in the app and most calls don't touch triggers.
  let inheritedLadder: ResolvedTrigger[] = [];
  // A holding's widest stop: what we paid and its analyst's percent (lib/agent/triggers/stop-cap.ts).
  let stopCap: StopCap | null = null;
  // The owner's "Agents can only tighten a stop or a Stop watching line" (Settings → Triggers), for a holding and a
  // watch alike. A read that fails keeps it on: the line stays.
  let agentsOnlyRaiseStops = true;
  // The owner's "A holding must carry a sale" (Settings → Triggers). A read that fails keeps it on.
  let holdingMustCarrySale = true;
  // A holding whose playbook this call changes (to another, or to none): its lines follow the playbook, below.
  const setupOf = (id: string | null | undefined) => (isNamedSetup(id) ? id : null);
  const switchesHolding =
    args.setup_id !== undefined &&
    setupOf(args.setup_id) !== setupOf(existing.setupId) &&
    existing.status === "HOLDING" &&
    !isTerminalTransition &&
    parseTriggersResilient(existing.triggers).dropped === 0;
  if ((triggerOps.length > 0 || switchesHolding) && !isTerminalTransition) {
    const analystId = existing.researchRun?.agentConfigId ?? null;
    if (existing.status === "HOLDING") {
      stopCap = await loadStopCap({ analystId, ticker: existing.ticker, direction: existing.direction }).catch(() => null);
    }
    try {
      const account = await prisma.account.findUnique({ where: { id: ctx.accountId }, select: { agentsOnlyRaiseStops: true, holdingMustCarrySale: true } });
      agentsOnlyRaiseStops = account?.agentsOnlyRaiseStops ?? true;
      holdingMustCarrySale = account?.holdingMustCarrySale ?? true;
    } catch {
      agentsOnlyRaiseStops = true;
      holdingMustCarrySale = true;
    }
    const levelSources = analystId
      ? (await loadLevelSources([analystId])).get(analystId)
      : undefined;
    inheritedLadder = resolveThesisLadder(
      {
        triggers: [],
        triggerState: {},
        status: existing.status,
      },
      levelSources,
      `thesis=${args.thesis_id}`,
    );
  }

  // Build the patch. Only set keys the agent supplied — undefined ≠ null.
  const patch: UpdatePatch = {};

  // ── Narrative section reconciliation (PR-9 flat schema) ──────────────
  // The section args (bull_case / bear_case) take precedence over the
  // legacy plain-string args (thesis_bullets / risk_flags). Legacy values
  // are wrapped in the new JSONB shape.
  if (args.bull_case !== undefined) {
    patch.bullCase = args.bull_case;
  }
  if (args.bear_case !== undefined) {
    patch.bearCase = args.bear_case;
  }
  if (args.company !== undefined) patch.company = args.company;
  // Stamp researchUpdatedAt if any V2 section was touched (drives the
  // daily-run staleness gate).
  if (
    args.company !== undefined ||
    args.bull_case !== undefined ||
    args.bear_case !== undefined
  ) {
    patch.researchUpdatedAt = new Date();
  }

  if (args.core_belief !== undefined) patch.coreBelief = args.core_belief;
  if (args.kpis !== undefined) patch.kpis = args.kpis;
  // A refresh's KPIs against the last thesis's: struck with a reason, or gone with none (g-kpi-dropped). Never a refusal.
  const kpiCheck = args.kpis !== undefined ? kpiChanges(existing.kpis, args.kpis, args.kpis_struck) : null;
  const kpiNote = unexplainedKpiText(kpiCheck?.unexplained ?? []);
  const kpiData = kpiNote ? { kpis_dropped_without_reason: kpiCheck!.unexplained, kpis_note: kpiNote } : {};
  const kpiChange: ThesisFieldChanges = {
    ...(kpiCheck?.struck.length ? { kpisStruck: { from: null, to: kpiCheck.struck } } : {}),
    ...(kpiCheck?.unexplained.length ? { kpisDropped: { from: null, to: kpiCheck.unexplained } } : {}),
  };
  // The entry / target / stop columns are NOT written here. A level change
  // is a trigger op; the columns are recomputed from the resulting trigger
  // list in the ops block below. Writing the column directly is
  // how SNOW ended up showing a $256 stop that nothing would ever have
  // sold at. See docs/plans/LEVELS_AS_TRIGGERS.md.
  // PENDING-promotion direction flip (guarded above so this only runs on
  // legal transitions). A PASS (incl. PENDING → PASS) flips status to
  // PASSED and clears triggers; PENDING → LONG/SHORT stays WATCHING with
  // the structural fields the agent supplied.
  if (args.direction !== undefined) {
    if (args.direction === "PASS") {
      // PASS = researched-and-declined → PASSED (was ARCHIVED before the
      // status-taxonomy migration; the walk-away change_status:"ARCHIVED"
      // path below is unchanged).
      //
      // P1-24 PASS-off-direction: the pass fact now lives ENTIRELY on
      // status=PASSED. `direction` is nulled — `LONG|SHORT|null` is the
      // only legal column domain. The agent still SENDS direction:"PASS"
      // (kept call signal), we just don't store it. Readers identify a
      // pass via status=PASSED (see isPassedThesis).
      patch.direction = null;
      patch.status = "PASSED";
      patch.closedAt = new Date();
      patch.closeReason = args.rationale?.slice(0, 500) ?? null;
      patch.triggers = [] as unknown as object;
    } else {
      // LONG / SHORT — the only other legal direction promotion (out of
      // an unresearched seed; guarded above).
      patch.direction = args.direction;
    }
  }
  // Conviction Expression v4 — persist patched conviction fields.
  // Coherence + consistency gates above already ran; values here are
  // safe to write.
  if (args.conviction !== undefined) patch.conviction = args.conviction;
  if (args.conviction_rationale !== undefined)
    patch.convictionRationale = args.conviction_rationale;
  if (args.outlook !== undefined) patch.outlook = args.outlook;
  // The opinion: the full view at today's price (the column keeps its old name, outlookReason).
  if (args.opinion !== undefined) patch.outlookReason = args.opinion;
  if (args.setup_id !== undefined) patch.setupId = args.setup_id;
  if (args.catalyst_date !== undefined)
    patch.catalystDate = args.catalyst_date ? new Date(args.catalyst_date) : null;
  // next_review_at is gone (DAV-195 L7). Review cadence is a trigger:
  // "review every N days", counted from the last actual review, cascading
  // account -> analyst -> thesis like every other level. An agent that
  // wants this name looked at more often edits that trigger; it does not
  // type a date. Every surface derives the due date at read time (DAV-221).
  // ── Apply the trigger ops ────────────────────────────────────────────
  // Rules run per op on the resulting list (one per price slot, the
  // ratchet on a held stock, a rationale on an agent's level change); a
  // refused op is reported by id and the rest lands. Then ONE check on the
  // resulting levels — ordering — replaces the argument gate and the
  // derived-tuple gate that used to run here.
  if (triggerOps.length > 0) {
    if (isTerminalTransition) {
      opResults.push(
        ...triggerOps.map((o) => ({
          op: o.op === "level" || o.op === "replace" ? ("edit" as const) : o.op,
          id: "id" in o ? o.id : "",
          ok: false,
          text: "Trigger change",
          reason: "The thesis is being retired in this call — its triggers are cleared with it.",
        })),
      );
    } else if (parseTriggersResilient(existing.triggers).dropped > 0) {
      // A write must not "repair" a list by dropping what it can't parse —
      // that would silently delete a stop. Say so; nothing changes.
      opResults.push(
        ...triggerOps.map((o) => ({
          op: o.op === "level" || o.op === "replace" ? ("edit" as const) : o.op,
          id: "id" in o ? o.id : "",
          ok: false,
          text: "Trigger change",
          reason: `$${existing.ticker} carries a trigger that cannot be parsed — fix the stored triggers before editing them.`,
        })),
      );
    } else {
      const levelDirection = ("direction" in patch ? patch.direction : existing.direction) as string | null;
      const levelStatus = (patch.status ?? existing.status) as string | null;
      const existingTriggers = parseTriggersResilient(existing.triggers).triggers as Trigger[];
      // The old playbook's watch triggers come off as code's removal (the save's, not the model's), then the rest of the call as the agent's.
      const isOff = (o: TriggerOp) => o.op === "remove" && playbookOff.has(o.id);
      const off = triggerOps.some(isOff)
        ? applyTriggerOps({ stored: existingTriggers, inherited: inheritedLadder, ops: triggerOps.filter(isOff), direction: levelDirection, status: levelStatus, actor: "SYSTEM", mintId: () => randomUUID() })
        : null;
      const apply = (ops: TriggerOp[]) => applyTriggerOps({
        stored: off?.triggers ?? existingTriggers,
        inherited: inheritedLadder,
        ops: ops.filter((o) => !isOff(o)),
        direction: levelDirection,
        status: levelStatus,
        actor: "AGENT",
        // Only the owner's chat may make a buy, add or trim Auto.
        ownersWord: ctx.runMode === "PRINCIPAL_CHAT",
        // The live price, for the refusals' distances; it never picks a trigger's side.
        currentPrice: resolvedPriceAtTime,
        stopCap,
        agentsOnlyRaiseStops,
        mintId: () => randomUUID(),
      });
      const rest = apply(triggerOps);
      const applied = { triggers: rest.triggers, results: [...(off?.results ?? []), ...rest.results] };
      const check = applied.results.some((r) => r.ok)
        ? checkLadder({ triggers: applied.triggers, inherited: inheritedLadder, direction: levelDirection, status: levelStatus, actor: "AGENT", holdingMustCarrySale })
        : null;
      // An op that changes nothing is a no-op here, not a refusal.
      opResults.push(...applied.results.filter((r) => !r.unchanged));

      if (check && !check.ok) {
        // The refusal offers taking the price lines off as an exit; name the
        // exact ids so the agent doesn't guess (MSFT 2026-09-14 was told
        // to send the whole list again, an argument that no longer exists).
        const message = `${check.message} ${setDownInstruction(existingTriggers, levelDirection)}`.trim();
        // A seed's commitment is its triggers: without a valid set nothing lands.
        if (isUnresearchedSeed(existing.direction)) {
          return {
            summary: `Refused update on $${existing.ticker} — the triggers it leaves are invalid (${check.error}).`,
            data: { ok: false, error: check.error, message, trigger_ops: notApplied(opResults, check.error) },
            sources: [],
          };
        }
        // On a thesis with a view the trigger changes are refused together
        // and the rest of the call lands.
        refusedFields.push({ field: "triggers", reason: message, why: "the triggers they leave are invalid" });
        const error = check.error;
        opResults.splice(
          0,
          opResults.length,
          ...opResults.map((r) =>
            r.ok ? { ...r, ok: false, reason: `Not applied — refused with this call's other trigger changes: the triggers they leave are invalid (${error}).` } : r,
          ),
        );
      } else if (check?.ok) {
        patch.triggers = applied.triggers as unknown as object;
        if (check.note) claimNotes.push(check.note);
        // The claim may still name a trigger's price this call moved, each trigger against itself.
        claimNotes.push(
          ...claimNamesOldLevel({
            before: existingTriggers,
            after: applied.triggers,
            coreBelief: (patch.coreBelief ?? existing.coreBelief) ?? null,
            kpis: patch.kpis ?? existing.kpis ?? [],
          }),
        );
      }
    }
  }

  // ── A holding whose playbook changes: its lines follow the playbook ─
  // (g-who-moves, g-csco-wrong-playbook; DAV-285 wrote only the fill lines on
  // a held stock's first playbook). After the agent's own ops, so a line it
  // just wrote is left alone. The old playbook's lines for a holding come off
  // as an agent's edit, so the owner's "Agents can only tighten a stop" keeps
  // a protective one on, and the floor never moves (holdingLinesOff). Its
  // sale on the close (a breakout's pivot, a flag's high: the playbook's own
  // failure line, isCloseSaleLine) comes off with the playbook, as the switch's
  // edit, the way the new playbook's goes on, whatever that setting (the
  // owner's yes on hub gap g-switch-close-sale, Dec 7). The new playbook's go
  // on as the fill writes them, priced from today's chart, our cost and the
  // floor (holdingLineOps). One line on the stock's Activity says the switch
  // (playbookNotes, on this save's row).
  if (switchesHolding) {
    const direction = ("direction" in patch ? patch.direction : existing.direction) as string | null;
    const base = (patch.triggers ?? parseTriggersResilient(existing.triggers).triggers) as Trigger[];
    const named = isNamedSetup(args.setup_id) ? args.setup_id : null;
    const templates = named ? await loadPlaybook(ctx.accountId, named) : null;
    const offLines = holdingLinesOff(base, direction);
    const closeSalesOff = offLines.filter((t) => isCloseSaleLine(t));
    const agentsOff = offLines.filter((t) => !isCloseSaleLine(t));
    const sales = closeSalesOff.length
      ? applyTriggerOps({ stored: base, inherited: inheritedLadder, ops: closeSalesOff.map((t) => ({ op: "remove" as const, id: t.id })), direction, status: "HOLDING", actor: "SYSTEM", mintId: () => randomUUID() })
      : null;
    const afterSales = sales?.triggers ?? base;
    const rest = agentsOff.length
      ? applyTriggerOps({ stored: afterSales, inherited: inheritedLadder, ops: agentsOff.map((t) => ({ op: "remove" as const, id: t.id })), direction, status: "HOLDING", actor: "AGENT", currentPrice: resolvedPriceAtTime, stopCap, agentsOnlyRaiseStops, mintId: () => randomUUID() })
      : null;
    const off = sales || rest ? { triggers: rest?.triggers ?? afterSales, results: [...(sales?.results ?? []), ...(rest?.results ?? [])] } : null;
    const afterOff = off?.triggers ?? base;
    const floor = afterOff.find((t) => t.action === "EXIT" && levelSlotOf(t, direction) === "FLOOR");
    const analystId = existing.researchRun?.agentConfigId ?? ctx.analystId ?? null;
    const position = named && analystId
      ? await prisma.position.findFirst({ where: { analystId, symbol: existing.ticker, status: "OPEN" }, select: { avgCost: true }, orderBy: { openedAt: "desc" } }).catch(() => null)
      : null;
    const at = {
      chart: holdingLinesNeedTheChart(templates) ? await loadFillChart(existing.ticker) : null,
      buy: position?.avgCost != null ? Number(position.avgCost) : null,
      sale: floor ? typedPriceOf(floor) : null,
    };
    const { ops: onOps, notWritten } = named ? holdingLineOps(templates, afterOff, at) : { ops: [], notWritten: [] };
    const on = onOps.length
      ? applyTriggerOps({ stored: afterOff, inherited: inheritedLadder, ops: onOps, direction, status: "HOLDING", actor: "SYSTEM", mintId: () => randomUUID() })
      : null;
    const results = [...(off?.results ?? []), ...(on?.results ?? [])];
    opResults.push(...results.filter((r) => !r.unchanged));
    if (results.some((r) => r.ok)) patch.triggers = (on?.triggers ?? afterOff) as unknown as object;
    const stayed = offLines.filter((t) => (off?.results ?? []).some((r) => r.id === t.id && !r.ok)).map((t) => sentenceOf(t));
    switchNote = playbookSwitchLine({ from: existing.setupId, to: named, off: (off?.results ?? []).filter((r) => r.ok).length, on: (on?.results ?? []).filter((r) => r.ok).length, floor: floor ? sentenceOf(floor) : null, stayed });
    playbookNotes.push(
      { op: "kept", id: "", text: switchNote },
      ...notWritten,
    );
    // The run that switched read this playbook only as a buy, or as one of a list: the reply gives it as the stock's
    // own, the block a run on the stock opens with (its rules: how it adds, how its floor moves, what it does at a
    // report; then its lines for a holding, each marked on the stock or not). The same for every caller.
    const overrides = await loadSetupOverrides(ctx.accountId);
    const setup = named ? getSetup(named, overrides) : null;
    if (setup) switchedTo = stockPlaybookText({ ticker: existing.ticker, held: true, triggers: on?.triggers ?? afterOff }, setup, templates);
  }

  // ── A watch moved onto another playbook (expert review 1.16-5) ──────
  // edit_triggers sent the old playbook's lines off as the playbook's (playbook_off_ids, as the Writer's save does) and
  // the new one's on (watchMoveWrites, the Writer's own rule). One line on the stock's Activity says the move, counted
  // from the stock's lines as the save leaves them: what came off, what of the new playbook's went on, what stayed.
  if (extra.watchMove && patch.setupId !== undefined && existing.status === "WATCHING") {
    const before = parseTriggersResilient(existing.triggers).triggers as Trigger[];
    const after = (patch.triggers ?? before) as Trigger[];
    const afterIds = new Set(after.map((t) => t.id));
    const beforeIds = new Set(before.map((t) => t.id));
    const off = extra.watchMove.off;
    // The save's summary lists this note with the ops that landed: it is said once.
    const moveNote = playbookSwitchLine({
      from: existing.setupId,
      to: isNamedSetup(patch.setupId as string) ? (patch.setupId as string) : null,
      off: off.filter((id) => !afterIds.has(id)).length,
      on: after.filter((t) => t.playbook === "WATCH" && !beforeIds.has(t.id)).length,
      floor: null,
      stayed: before.filter((t) => off.includes(t.id) && afterIds.has(t.id)).map((t) => sentenceOf(t)),
      watch: true,
    });
    playbookNotes.push({ op: "kept", id: "", text: moveNote }, ...extra.watchMove.notWritten.map((text) => ({ op: "kept", id: "", text })));
  }

  // Status transitions get extra paperwork.
  let updateType: ThesisUpdateType = "UPDATED";
  if (args.change_status === "ARCHIVED") {
    // Terminal-without-trade-or-invalidation. Used for agent/user walking
    // away from coverage (user UI remove; editor remove). NOT for a
    // researched-and-declined PASS — that's direction:"PASS" → status=PASSED
    // above. Exiting a held position is close_position, which retires the thesis (sold)
    // itself — there's no agent CLOSED verb here anymore.
    // P1-24: walk-away ARCHIVED → RETIRED + retiredReason=DROPPED.
    patch.status = "RETIRED";
    patch.retiredReason = "DROPPED";
    patch.closedAt = new Date();
    patch.closeReason = args.rationale?.slice(0, 500) ?? null;
    // Existing ThesisUpdateType taxonomy doesn't have ARCHIVED. Use
    // STATUS_CHANGED so the audit log captures the from/to in fieldChanges.
    updateType = "STATUS_CHANGED";
  } else if (args.change_status === "WATCHING" && existing.status === "WATCHING") {
    // Already watching. The verb is a no-op and the rest of the call lands
    // as an ordinary review — VST 2026-09-23 and PLTR 2026-09-23 were
    // refused whole for this (watching_transition_from_non_promoted).
  } else if (args.change_status === "WATCHING") {
    // ── Back to WATCHING ────────────────────────────────────────────────
    // Two legal sources:
    //   • PROMOTED — the opt-out on the first live run. The analyst decides
    //     not to re-enter this name live; the next run re-evaluates.
    //     Conviction context (paperTenureDays / P&L / review count) stays
    //     on the row for reference; promotedAt clears.
    //   • RETIRED(SOLD) — a stock we sold, put back on watch after the one
    //     review every sale now gets (DAV-240). The terminal stamps come
    //     off so the row is an ordinary watch again: the five-minute check
    //     already scores WATCHING rows, so a re-entry level fires with
    //     nothing new built.
    const violation = checkWatchingOptOut(transitionInput);
    if (violation) {
      refuseField(
        "change_status",
        String(violation.data.message ?? violation.summary),
        existing.status === "HOLDING" ? "the position is still open" : `not from ${existing.status.toLowerCase()}`,
      );
    } else {
      patch.status = "WATCHING";
      patch.promotedAt = null;
      if (existing.status === "RETIRED") {
        patch.retiredReason = null;
        patch.closedAt = null;
        patch.closeReason = null;
      }
      // Watched again, sold or promoted and not bought, it has no position: every line that needs one comes
      // off with the status, each a line in Activity: a sale, a trim, an add, and a line counted from our buy
      // or our cost. These are the lines the trigger tool refuses on a watch (actionProblem, readsThePosition).
      // Expert review 4.3-5: V (Nov 20) and IOT (Dec 4) kept "Review 60 days after the buy" on a watch.
      const list = parseTriggersResilient(patch.triggers ?? existing.triggers).triggers as unknown as Trigger[];
      const needsAPosition = (t: Trigger) => {
        if (actionProblem(t.action, { held: false })) return true;
        try {
          const w = shapeOf(t.predicate);
          return w != null && readsThePosition(w);
        } catch {
          return false;
        }
      };
      const gone = list.filter(needsAPosition);
      if (gone.length) {
        patch.triggers = list.filter((t) => !needsAPosition(t)) as unknown as object;
        opResults.push(...gone.map((t) => ({ op: "remove" as const, id: t.id, ok: true, text: `Removed: ${describeTrigger(t)}` })));
      }
      updateType = "STATUS_CHANGED";
    }
  }
  // P1-24: the legacy WATCHING/PROMOTED → ACTIVE promotion path was removed
  // from this tool. Entering a position is place_trade (it flips the thesis
  // WATCHING/PROMOTED → HOLDING atomically with the Alpaca fill and computes
  // the levels from the actual entry); the agent no longer sets a holding
  // status via update_thesis.

  // ── Stamp when we looked (DAV-193, relocated by DAV-195 L7) ─────────
  // The clock counts from when we last LOOKED, so there is nothing to
  // compute: record the fact and let the cadence trigger do the
  // arithmetic. Every surface that shows a review date derives it at
  // read time from this stamp (DAV-221 — the cached column is gone).
  //
  // A decline is not a review and never reaches here — declining a sell
  // proposal leaves the market condition true, so that trigger fires again
  // tomorrow, unchanged. This is the other thing: the analyst looked, even
  // if it concluded nothing changed. If a run skips the thesis or crashes,
  // nothing is stamped and it stays due.
  // The Portfolio Manager's note is not the analyst's review: the stock's clock keeps counting.
  if (isNote && patch.status !== "RETIRED" && patch.status !== "PASSED" && !isAccountRun(ctx)) {
    patch.lastReviewedAt = new Date();
  }

  // ── Narrative-only patches collapse to REVIEWED ──────────────────────
  // A "narrative-only" patch touches only fields the agent can fill on
  // every housekeeping pass without anything structural having changed:
  // a rewritten reasoningSummary, a re-keyed riskFlags list, refreshed
  // thesisBullets. Under gpt-4o the agent would
  // call update_thesis(rationale) with no other fields and the
  // empty-patch path below classified the row as REVIEWED. Under gpt-5.5
  // (swap day 2026-05-12) the agent is verbosely chattier and fills
  // narrative fields on every closeout, so the audit log collapsed: 0
  // REVIEWED rows from morning-runs since the swap, all 18-37 daily
  // UPDATED. That destroys the audit-log signal — run-reviews can no
  // longer separate "agent reviewed it" from "agent actually changed
  // something."
  //
  // Solution: classify a non-empty patch that touches only narrative
  // keys as REVIEWED, same as the empty-patch path below. Status
  // transitions (already set above as STATUS_CHANGED)
  // stay as-is — narrative reclassification only applies to the default
  // UPDATED bucket.
  //
  // A7 from docs/plans/SYSTEM_AUDIT_2026_05_19.md.
  // PR-9 flat schema: the patch writes `bullCase` / `bearCase` (the legacy
  // thesis_bullets / risk_flags args are wrapped into those keys above), so
  // the narrative set must name the keys that actually land in the patch.
  // `researchUpdatedAt` rides along — it is auto-stamped whenever any
  // narrative section arrives, and must not make a narrative-only patch look
  // structural. The stale legacy names here were
  // half of the empty-diff audit hole (GAPS P2, prerequisite for P1-33):
  // narrative refreshes stopped collapsing to REVIEWED and instead landed as
  // UPDATED rows whose diff dropped every key.
  const NARRATIVE_KEYS = new Set([
    "bullCase",
    "bearCase",
    "researchUpdatedAt",
  ]);
  // The review stamp above is when we looked, not a change. Since it went
  // into the patch (2026-08-25) every call counted as a change: runs wrote
  // no REVIEWED row for six weeks, and the declined-sale bar in
  // the run's close-out (then complete_run), which a review must not clear,
  // cleared on any call.
  const changedKeys = Object.keys(patch).filter((k) => k !== "lastReviewedAt");
  const isNarrativeOnly =
    changedKeys.length > 0 &&
    updateType === "UPDATED" &&
    changedKeys.every((k) => NARRATIVE_KEYS.has(k));
  if (isNarrativeOnly) {
    updateType = "REVIEWED";
  }

  // Empty patch (only rationale supplied)? That's a REVIEWED row, not
  // an UPDATED row. Useful when housekeeping looks at a thesis and
  // decides it's still right — we want a paper trail of "agent looked
  // here on this date" without polluting the diff log.
  //
  // A REVIEWED-only touch stamps the same clock as any other review —
  // looking IS the event, whether or not anything changed. The per-label
  // cadence lookup that used to live here is gone with the second copy of
  // the review clock; the cadence is a trigger now and it reads this stamp.
  // What the call could not change, said once at the end of the reply.
  const notChanged = [
    ...refusedFields.map((r) => `Not changed: ${r.field}. ${r.reason}`),
    ...(stillPromoted ? ["Still promoted until place_trade or watch_again."] : []),
  ].join(" ");
  const refusedData = refusedFields.length ? { refused_fields: forAgent(refusedFields) } : {};
  // The record tells the truth: what the call asked for and did not get
  // goes on its own audit row, and the Activity feed shows it as a chip.
  // A trigger number that did not land is named by the trigger's id (PLTR 10-15: the $191 floor).
  const notAppliedList = [
    ...refusedFields.map(({ field, to, why, reason }) => ({ field, ...(to !== undefined ? { to } : {}), why, reason })),
    ...opResults.filter((r) => !r.ok && r.to !== undefined).map((r) => ({ field: "triggers", id: r.id, to: r.to, why: r.text, reason: r.reason })),
  ];
  const notAppliedChange: ThesisFieldChanges = notAppliedList.length ? { notApplied: { from: null, to: notAppliedList } } : {};
  // A verdict that was refused is named in notChanged, not said as saved.
  const savedVerdict = verdict && (VERDICTS as readonly string[]).includes(verdict) ? verdict : undefined;
  const noteSaved = (moved: { conviction?: unknown; outlook?: unknown }) =>
    noteSavedLine({
      ticker: existing.ticker,
      verdict: savedVerdict,
      conviction: { from: existing.conviction, to: (moved.conviction as string | undefined) ?? existing.conviction },
      outlook: { from: existing.outlook, to: (moved.outlook as string | undefined) ?? existing.outlook },
    });
  if (changedKeys.length === 0) {
    if (ctx.dryRun) return dryRunPassed(existing.ticker, opResults, refusedFields, kpiData);
    // A door with no note that changed nothing writes no line and leaves the review clock, its refusals in the reply.
    if (!isNote) {
      return {
        summary: `Nothing changed on $${existing.ticker}.${notChanged ? ` ${notChanged}` : ""}`,
        data: { ok: true, thesis_id: existing.id, ticker: existing.ticker, type: "UNCHANGED" as const, trigger_ops: opResults, ...refusedData },
        sources: [],
      };
    }
    const reviewedAt = isAccountRun(ctx) ? existing.lastReviewedAt : new Date();
    if (!isAccountRun(ctx)) await prisma.thesis.update({ where: { id: existing.id }, data: { lastReviewedAt: reviewedAt } });

    // Awaited (was void). Both the morning-research coverage gate and
    // the tactical-run close-out gate query ThesisUpdate immediately
    // after the agent finishes — fire-and-forget races caused false
    // FAILED on legitimate REVIEWED-only runs.
    await writeThesisUpdate({
      thesisId: existing.id,
      type: "REVIEWED",
      summary: `Reviewed ${existing.ticker} thesis — no changes`,
      rationale: args.rationale,
      ...(notAppliedList.length ? { fieldChanges: notAppliedChange } : {}),
      runId: ctx.runId,
      ...answered,
      priceAtTime: resolvedPriceAtTime,
      ...review,
    });
    const reviewedMeans = catalystDateMissing(existing);
    const head = extra.noteAnswer ? noteSaved({}) : `Reviewed ${existing.ticker} thesis: no changes.`;
    return {
      summary: `${head}${reviewedMeans.length ? ` ⚠ ${reviewedMeans[0]}` : ""}${notChanged ? ` ${notChanged}` : ""}`,
      data: {
        ok: true,
        thesis_id: existing.id,
        ticker: existing.ticker,
        type: "REVIEWED" as const,
        trigger_ops: opResults,
        ...refusedData,
        ...(reviewedMeans.length ? { what_this_means: reviewedMeans } : {}),
        card: thesisToCardData({ ...existing, lastReviewedAt: reviewedAt }, await paidFor(existing, ctx.analystId)),
      },
      sources: [],
    };
  }

  // Compute the diff BEFORE applying so the field-changes payload reflects
  // only what actually moved.
  //
  // These are the keys the patch above can actually write (PR-9 flat
  // schema). The pre-PR-9 legacy names (reasoningSummary / thesisBullets /
  // riskFlags / confidenceScore) sat here long after the patch stopped
  // writing them, so every narrative/section change fell through
  // the diff — 47% of UPDATED rows carried an empty fieldChanges (GAPS P2
  // audit hole, prerequisite for P1-33). Keep this list in lockstep with
  // the patch assembly above.
  const diffFields = [
    // Narrative (flat schema)
    "company",
    "bullCase",
    "bearCase",
    // Belief
    "coreBelief",
    "kpis",
    "outlook",
    "outlookReason",
    "conviction",
    "convictionRationale",
    "direction",
    "catalystDate",
    // The playbook: a switch is kept from → to, which the trade we're in reads (lib/agent/context/the-trade.ts).
    "setupId",
    // Lifecycle
    "status",
    "retiredReason",
  ] as const;
  // Bulky JSONB sections store a short preview instead of two full copies
  // per row. Scalars keep exact from/to. The trigger list is NOT diffed:
  // the ops the caller sent are the change, stored verbatim below, and the
  // Activity feed renders those lines ("Entry $183 → $190").
  const BULKY_DIFF_KEYS = [
    "bullCase",
    "bearCase",
  ] as const;
  const prevSnapshot = Object.fromEntries(
    diffFields.map((f) => [f, (existing as Record<string, unknown>)[f]]),
  );
  const nextSnapshot: Record<string, unknown> = { ...prevSnapshot };
  for (const [k, v] of Object.entries(patch)) {
    if (k in nextSnapshot) nextSnapshot[k] = v;
  }
  const fieldChanges = compactFieldChanges(
    diffThesisFields(prevSnapshot, nextSnapshot, [...diffFields]),
    BULKY_DIFF_KEYS,
  );
  // A removal keeps the reason edit_triggers was given for it.
  const landedOps = [...acceptedOps(opResults).map((o) => (o.op === "remove" && extra.removeReasons?.[o.id] ? { ...o, reason: extra.removeReasons[o.id] } : o)), ...playbookNotes];
  if (landedOps.length > 0) fieldChanges.triggerOps = { from: null, to: landedOps };
  const changedFields = Object.keys(fieldChanges);
  Object.assign(fieldChanges, notAppliedChange, kpiChange, isNote ? {} : NO_NOTE);

  // The structural-belief gate that lived here (P0-1) is gone. It refused
  // any change to the target or the floor unless a belief field changed or
  // `structural_unchanged_reason` was sent — and because levels are
  // triggers, taking the price lines off tripped it too: GD 2026-09-25 and
  // ISRG 2026-09-23 were refused for removing their floor and target
  // triggers, and each run got past it by copying its rationale into
  // `structural_unchanged_reason`. A gate satisfied by repeating the
  // sentence next to it is not a gate. A level change already carries
  // its rationale; that is the record. The optional reason field that
  // outlived the gate printed "[Belief unchanged: …]" under 94 of 274
  // Activity notes in the ten days to 2026-10-05, often the note again
  // word for word; it went with the voice rules (lib/agent/voice.ts).

  // Check-only call: every refusal above has had its chance.
  if (ctx.dryRun) return dryRunPassed(existing.ticker, opResults, refusedFields, kpiData);

  // Build a punchy summary line for the timeline list view. The trigger
  // ops lead, one line each — a moved entry IS the entry change, not
  // "triggers updated" plus a separate column line.
  const summaryParts: string[] = landedOps.map((o) => o.text);
  if (fieldChanges.status) {
    summaryParts.push(
      `${fieldChanges.status.from} → ${fieldChanges.status.to}`,
    );
  }
  if (
    fieldChanges.coreBelief ||
    fieldChanges.bullCase ||
    fieldChanges.bearCase ||
    fieldChanges.kpis
  ) {
    summaryParts.push("rationale updated");
  }
  const verb = updateType === "REVIEWED" ? "Reviewed" : "Updated";
  const summary =
    summaryParts.length > 0
      ? `${verb} ${existing.ticker}: ${summaryParts.join(", ")}`
      : `${verb} ${existing.ticker} thesis`;

  // The line this save writes on the stock's Activity.
  const line = {
    type: updateType,
    summary,
    rationale: args.rationale,
    fieldChanges,
    runId: ctx.runId,
    ...answered,
    priceAtTime: resolvedPriceAtTime,
    ...review,
  };
  // The save's columns; the trigger list, when the save changes it, through the stock's one write of its triggers.
  const writePatch = async (db: TriggerWriter, data: typeof patch) => {
    const { triggers, ...others } = data;
    if (triggers !== undefined) await saveTriggers(db, existing.id, triggers as unknown as Trigger[], others as object);
    else await db.thesis.update({ where: { id: existing.id }, data: others as object });
  };

  // Apply. A watch that ends goes through the one write that ends a watch (endWatch, lib/proposals/watch-ends.ts):
  // its working buys cancelled at the broker, then the stock retired with its waiting buys withdrawn (one approved
  // or filled since the cancel keeps the watch, refused in words), then this save's line. A stock we held whose
  // position is gone retires the same way, in one write with its buys.
  if (args.change_status === "ARCHIVED" && patch.status === "RETIRED") {
    const { status: _s, retiredReason: _r, closedAt: _c, closeReason, ...others } = patch;
    void _s;
    void _r;
    void _c;
    if (existing.status === "WATCHING") {
      const out = await endWatch({
        thesisId: existing.id,
        reason: (closeReason as string | null | undefined) ?? null,
        buysWhy: ANALYST_STOPPED_WATCHING,
        line,
        ...(Object.keys(others).length > 0 ? { alsoSave: (tx: TriggerWriter) => writePatch(tx, others) } : {}),
      });
      if (out.refused) return { summary: out.refused, data: { ok: false, error: "watch_kept", message: out.refused }, sources: [] };
      if (!out.ended) {
        const message = `$${existing.ticker} is no longer watched: nothing changed.`;
        return { summary: message, data: { ok: false, error: "not_watching", message }, sources: [] };
      }
    } else {
      const working = await cancelWorkingBuys(existing.id, ANALYST_STOPPED_WATCHING);
      if ("refused" in working) return { summary: working.refused, data: { ok: false, error: "buy_not_cancelled", message: working.refused }, sources: [] };
      try {
        await prisma.$transaction(async (tx) => {
          await writePatch(tx, patch);
          await endTheWatchsBuys(tx, existing.id, ANALYST_STOPPED_WATCHING, new Date());
        });
      } catch (err) {
        if (!(err instanceof WatchKept)) throw err;
        return { summary: err.message, data: { ok: false, error: "watch_kept", message: err.message }, sources: [] };
      }
      await writeThesisUpdate({ thesisId: existing.id, ...line });
    }
  } else {
    try {
      await writePatch(prisma, patch);
    } catch (updErr: unknown) {
      // THESIS_RESEARCH_V2 fallback — mirrors record_thesis.ts. If the
      // Prisma client is out of sync with the schema (e.g. the V2 columns
      // haven't been regenerated locally), retry the update without those
      // fields so the rest of the patch lands. Loud log so we notice if
      // this fires in production — the schema migration shipped in
      // PR #278 + PR-9 so it should never trigger, but the strip mirrors
      // record_thesis's defense-in-depth.
      const errMsg = updErr instanceof Error ? updErr.message : String(updErr);
      const isUnknownArgError =
        errMsg.includes("Unknown arg") ||
        errMsg.includes("Unknown argument") ||
        (errMsg.includes("researchUpdatedAt") && errMsg.includes("does not exist")) ||
        (errMsg.includes("bullCase") && errMsg.includes("does not exist")) ||
        (errMsg.includes("bearCase") && errMsg.includes("does not exist"));
      const hasV2Field =
        "researchUpdatedAt" in patch ||
        "bullCase" in patch ||
        "bearCase" in patch;
      if (isUnknownArgError && hasV2Field) {
        console.error(
          `[tool] update_thesis V2 FALLBACK for ${existing.ticker}: stripping V2 research columns. Prisma client appears out of sync. Full error: ${errMsg}`,
        );
        const {
          researchUpdatedAt: _rupdated,
          bullCase: _bcase,
          bearCase: _xcase,
          ...fallbackPatch
        } = patch;
        void _rupdated;
        void _bcase;
        void _xcase;
        await writePatch(prisma, fallbackPatch);
      } else {
        throw updErr;
      }
    }

    // Watchlist-collapse: Thesis is now the single store. WATCHING →
    // terminal transitions automatically remove the thesis from the
    // watchlist view (which is just `WHERE status='WATCHING'`). No
    // mirror table to sync.

    // Awaited (was void). The tactical-run close-out gate and the
    // morning-research coverage gate both query ThesisUpdate the moment
    // the agent finishes; fire-and-forget races dropped the row past
    // the gate's read horizon and false-failed legitimate runs.
    await writeThesisUpdate({ thesisId: existing.id, ...line });
  }
  const catalystNotes = catalystDateMissing({ ...existing, ...patch });
  const means = [...claimNotes, ...catalystNotes];
  // Back on watch with no buy (step 12, part 3): the status landed and
  // every price trigger the call sent was refused, so the stock is watched
  // with nothing to buy on. Said first, with the refusal's reason. DOCU
  // 2026-10-07: put back on watch, its 1.71:1 levels refused, and the reply
  // led with "Updated DOCU: WATCHING" as if the buy had come with it.
  const after = { ...existing, ...patch } as Record<string, unknown>;
  const sentLevels = triggerOps.some((o) => o.op === "add" && isPlanLevel(o.trigger, (after.direction as string | null) ?? null));
  const noBuyLeft = !parseTriggersResilient(after.triggers).triggers.some((t) => (t as Trigger).action === "ENTER");
  const backOnWatchNoBuy =
    fieldChanges.status?.to === "WATCHING" && sentLevels && noBuyLeft
      ? `Back on watch with no buy: ${refusedFields.find((r) => r.field === "triggers")?.reason ?? opResults.find((r) => !r.ok)?.reason ?? "the price triggers were not applied."}`
      : null;

  return {
    summary: [backOnWatchNoBuy, extra.noteAnswer ? noteSaved(patch) : summary, switchNote, ...claimNotes, ...catalystNotes, kpiNote, notChanged || null].filter(Boolean).join(" "),
    data: {
      ok: true,
      thesis_id: existing.id,
      ticker: existing.ticker,
      type: updateType,
      changed_fields: changedFields,
      trigger_ops: opResults,
      ...refusedData,
      ...kpiData,
      ...(means.length ? { what_this_means: means } : {}),
      ...(switchedTo ? { playbook: switchedTo } : {}),
      // Post-update thesis snapshot for the chat renderer. Merges the
      // pre-update record with the patch we just applied — no extra DB
      // read. Drives the "Wrote / edited theses" carousel.
      card: thesisToCardData({ ...existing, ...patch }, await paidFor({ ...existing, ...patch }, ctx.analystId)),
    },
    sources: [],
  };
}


/**
 * A dated event with no date (step 12, part 3): information, never a refusal.
 * A stock on a playbook whose triggers read the event date, with no date, can't be scheduled around: the
 * window line (setups.ts) has no day to count to. No row on the book
 * was in this state in the 90 days to 2026-10-09; the line is for the save
 * that would put one there.
 */
function catalystDateMissing(row: Record<string, unknown>): string[] {
  const live = row.status !== "RETIRED" && row.status !== "PASSED";
  if (!live || row.catalystDate != null) return [];
  // A line on the stock that reads the event date, whoever wrote it, can't fire with no date (ER-98, AVAV and ICE, Dec 9).
  const dated = (parseTriggersResilient(row.triggers).triggers as Trigger[]).filter((t) => conditionsOf(t.predicate as When).some((c) => c.variable === "event"));
  return [
    ...(triggersReadEventDate(row.setupId as string | null)
      ? [`${row.ticker}: the catalyst date is missing, and this playbook's triggers read the event date, so they cannot schedule around the event. Set catalyst_date to the date the company announced.`]
      : []),
    ...(dated.length
      ? [`${row.ticker} has no event date, so ${dated.length === 1 ? "this line on it reads one and" : `these ${dated.length} lines on it read one and`} can't fire until it has one: ${dated.map((t) => `"${sentenceOf(t)}"`).join(", ")}. Set catalyst_date to the date the company announced, or write the line on a date the stock has (its next report).`]
      : []),
  ];
}

/** What we paid, on a held stock: the open position's average cost. */
async function paidFor(t: { ticker: string; status?: unknown }, analystId: string | null | undefined): Promise<number | null> {
  if (t.status !== "HOLDING" || !analystId) return null;
  const position = await prisma.position
    .findFirst({ where: { analystId, symbol: t.ticker, status: "OPEN" }, select: { avgCost: true }, orderBy: { openedAt: "desc" } })
    .catch(() => null);
  return position?.avgCost != null ? Number(position.avgCost) : null;
}

/**
 * Map a Thesis row (from prisma) to the ThesisCardData shape consumed by
 * ThesisCardRenderer: the stock's own triggers as their sentences, and what
 * we paid on a holding. A stock has triggers and nothing else. The chat's
 * screen draws it; an agent reads the answer without it (thesis-reply.ts).
 * Five fields that were always empty or zero, and the old holding-period
 * label, are gone (expert review 4.3-1).
 */
function thesisToCardData(t: Record<string, unknown>, paid: number | null): {
  thesis_id: string;
  ticker: string;
  // P1-24: `LONG | SHORT | null`. A pass stores direction=null and carries
  // the pass fact on status=PASSED below; the renderer + sheet key on status.
  direction: "LONG" | "SHORT" | null;
  triggers: string[];
  paid: number | null;
  status: "HOLDING" | "WATCHING" | "PROMOTED" | "RETIRED" | "PASSED";
} {
  return {
    thesis_id: t.id as string,
    ticker: t.ticker as string,
    direction: (t.direction as "LONG" | "SHORT" | null) ?? null,
    triggers: (parseTriggersResilient(t.triggers).triggers as Trigger[]).map(describeTrigger),
    paid,
    status: (t.status as "HOLDING" | "WATCHING" | "PROMOTED" | "RETIRED" | "PASSED") ?? "WATCHING",
  };
}
