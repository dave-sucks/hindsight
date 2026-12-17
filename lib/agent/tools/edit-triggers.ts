/**
 * edit_triggers — a stock's triggers, one at a time: add, edit by id, remove
 * by id, and the playbook they are written on. The one place the trigger
 * shape lives among the action tools; every rule (the owner's hand edit wins,
 * only the owner lowers a sale's price, a seed is the Writer's) is the save's
 * (`saveThesis`, update-thesis.ts) through lib/agent/triggers/ops.ts.
 *
 * An add is one of the stock's playbook triggers by its reference (W1, H2), or
 * a trigger of the agent's own, where a price is a chart key ({gapDayHigh}) or a
 * line (the 50-day average): every agent run prices from the chart, and only
 * the chat types a price, from the owner's words. Code writes today's number
 * for both from the chart (`pricedTemplate`, lib/agent/knowledge/playbooks.ts)
 * before the save.
 *
 * The reply ends with the stock's triggers against the price (`triggersNow`,
 * lib/agent/triggers/true-now.ts): each line's distance, which already hold,
 * and a watch left with no buy or a holding with no working floor.
 */
import { actionProblem } from "@/lib/agent/triggers/condition/actions";
import { dayWords, namedDayOf } from "@/lib/agent/triggers/condition/measures/schedule";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { positionsOfTheses } from "@/lib/trading/position-thesis";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import { saveThesis } from "@/lib/agent/tools/update-thesis";
import { TRIGGER_EDITS } from "@/lib/agent/tools/thesis-fields";
import { editTriggerOpSchema, isChartKey, predicateInputSchema, triggerAddSchema, triggerEditSchema, triggerPredicateSchema, withToolNames, type TriggerEdit } from "@/lib/agent/triggers/schema";
import { NO_SETUP_FITS, PLACEHOLDERS, SETUP_IDS, fillTemplate, getSetup, isNamedSetup, playbookName, type Placeholder, type TemplatePredicate } from "@/lib/agent/knowledge/setups";
import { NO_EVENT_DATE, PLAYBOOK_UNREAD, fillValue, linesOf, notWrittenLine, lineThere, missingKeys, playbookRefs, pricedTemplate, stockPlaybookText, templateSentence, templateWords, watchMoveWrites, type FillPrices } from "@/lib/agent/knowledge/playbooks";
import { loadPlaybook } from "@/lib/agent/knowledge/load-playbook";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { loadFillChart } from "@/lib/proposals/fill-chart";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { levelSlotOf, typedPriceOf } from "@/lib/agent/triggers/price-levels";
import { playbookLineKey, triggerSlot } from "@/lib/agent/triggers/condition/slot";
import { conditionsOf, sentenceOf, type When } from "@/lib/agent/triggers/condition";
import { etDay } from "@/lib/agent/triggers/condition/read";
import type { Trigger } from "@/lib/agent/triggers/types";
import { collision, type TriggerOpResult } from "@/lib/agent/triggers/ops";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { editNumber } from "@/lib/agent/triggers/schema";
import { conditionHolds, type EvaluationContext } from "@/lib/agent/triggers/evaluate";
import { readNow, triggersNow } from "@/lib/agent/triggers/true-now";
import { triggersNowFor, withoutCard } from "@/lib/agent/tools/thesis-reply";
import type { ToolResult } from "@/lib/agent/tool-result";
import { refusedOpLine, refusedTriggerOps } from "@/lib/agent/gate-rejections";
import { resolveTriggerId, shortIds } from "@/lib/agent/triggers/short-id";
import { analystPlaybookIds, notTheAnalystsPlaybook } from "@/lib/agent/thesis-research/decision";
import { withReplyLines } from "@/lib/agent/reply-lines";
import type { OwnersAsk } from "@/lib/agent/owners-yes";

/** The chart keys a price may be, said once on the adds (the condition says which prices take one). */
const CHART_KEYS = `A chart key is a price code fills with today's number: ${Object.keys(PLACEHOLDERS).join(", ")}.`;

/** One of the stock's playbook triggers, by its reference as the playbook lists it; `reason`, as on any add (an old `rationale` reads). */
const playbookTrigger = z
  .preprocess(
    withToolNames,
    z.object({
      playbook_trigger: z.string().describe("A trigger of the stock's playbook by its reference as the playbook lists it (W1, H2). Code prices it from today's chart."),
      reason: z.string().optional().describe("Your note on it, when the playbook's reason isn't the one you'd give."),
    }),
  )
  .transform(({ reason, ...rest }) => ({ ...rest, ...(reason !== undefined ? { rationale: reason } : {}) }));

/** A trigger of the agent's own: a price or a move may be a chart key, whose number code writes. */
const ownTrigger = triggerAddSchema(predicateInputSchema({ keys: true }));

/**
 * One add: a playbook trigger by its reference, or one of the agent's own. A refusal is the one of the kind it
 * is ("condition: note takes no `value`: …"), never the union's "Invalid input" (expert review F2-1).
 */
function addItem<T extends z.ZodTypeAny>(own: T) {
  return z.union([playbookTrigger, own], {
    error: (iss) => {
      const tries = (iss as { errors?: Array<Array<{ path: PropertyKey[]; message: string }>> }).errors ?? [];
      const input = iss.input as Record<string, unknown> | null;
      const first = tries[input && typeof input === "object" && "playbook_trigger" in input ? 0 : 1]?.[0];
      return first ? `${first.path.length ? `${first.path.map(String).join(".")}: ` : ""}${first.message}` : undefined;
    },
  });
}

const schema = z.object({
  thesis_id: z.string().describe("The stock's thesis id."),
  add: z
    .array(addItem(ownTrigger))
    .max(20)
    .optional()
    .describe(`${TRIGGER_EDITS.add} ${CHART_KEYS}`),
  edit: z.array(triggerEditSchema(predicateInputSchema({ keys: true }), { keys: true })).optional().describe(TRIGGER_EDITS.edit),
  // Each op is an object with its reason, so a later field (a playbook reference, a key's value) is an addition, not a rename.
  remove: z
    .array(
      z.object({
        id: z.string().describe("The trigger's id, as shown on the thesis."),
        // Read by saveThesis onto the removal's Activity record (fieldChanges.triggerOps).
        reason: z.string().min(1).describe("Why it comes off, in a sentence."),
      }),
    )
    .optional()
    .describe("Triggers to remove, each by its id, with why it comes off."),
  setup_id: z
    .enum([...SETUP_IDS, NO_SETUP_FITS])
    .optional()
    .describe(
      "The playbook the stock is traded on; on a stock we hold, the one that manages the trade we're in. NONE when none fits; on a holding, only when none can, and your note says how it is managed until it is sold or moved. Send it alone, before the triggers you fit to it. " +
        "Naming another takes the old playbook's lines off (on a holding, its lines for a holding; the floor stays) and puts the new one's on, each priced from today's chart; a line that can't be priced today is left off, and the reply says which. NONE leaves a watch's lines as they are. " +
        "The reply gives the new playbook: its words and its lines.",
    ),
});

/** Every agent run prices from the chart: a price is a key or a line, never a typed number; any other number stays one. */
const writerOwnTrigger = triggerAddSchema(predicateInputSchema({ keys: true, noTypedPrices: true }));
// A price's new number is a key; a % or a multiple, or a day count, a number (the save checks the unit, ops.ts).
// A typed number an agent sends on a price anyway reaches priceEditsWith, which refuses it with the fix.
const writerEdit = triggerEditSchema(predicateInputSchema({ keys: true, noTypedPrices: true }), { keys: true, typedPrices: false });
const keyedSchema = schema.extend({
  add: z
    .array(addItem(writerOwnTrigger))
    .max(20)
    .optional()
    .describe(`${TRIGGER_EDITS.add} ${CHART_KEYS}`),
  edit: z.array(writerEdit).optional().describe(TRIGGER_EDITS.edit),
});
/** The Writer: the stock is the run's, and its decision names the playbook (its save writes the lines). */
const writerSchema = keyedSchema.omit({ thesis_id: true, setup_id: true });
/**
 * Any other run with its stock (a trigger run, After the buy): the stock is the run's, its playbook the agent's call.
 * After the buy names the playbook the buy actually was (g-csco-wrong-playbook); a Review on a watch moves it onto the
 * playbook whose setup it sees starting (expert review 1.16-5).
 */
const stockRunSchema = keyedSchema.omit({ thesis_id: true });

/** Every agent run prices from the chart; the owner's chat types a price from the owner's words. */
const pricesFromTheChart = (ctx: ToolContext) => ctx.runMode !== "PRINCIPAL_CHAT";

/**
 * A buy or add that is already true at today's price is saved, and the reply says what it does: it fires at the
 * next check (a close-only one at the 16:20 pass) and proposes the trade, through the owner's approval setting.
 * The same for every agent (expert review 4.2-9, Dec 3 2026). Until then a planner's was refused: PANW 2026-11-19,
 * After the buy wrote "Add if below $406.88 · only on the close" for a break above its old high with the stock near
 * $360, and a buy line the price had already passed could not be written by the Writer at all.
 */
export function tradeNowWarning(t: Pick<Trigger, "action" | "predicate">): string {
  const close = conditionsOf(t.predicate).some((c) => c.settings?.close === true);
  const when = close ? "at the 4:20 PM check if the stock closes past it" : "at the next check, within 5 minutes while the market is open";
  return `"${sentenceOf(t as Trigger)}" is already true at today's price: it fires ${when} and proposes the ${t.action === "ENTER" ? "buy" : "add"}. If you meant a price still ahead, change it.`;
}

const BUYS: ReadonlySet<string> = new Set(["ENTER", "ADD"]);

/** A named day this call landed that has already passed (in New York) is saved, and the reply says it fires at the next check. Pure. */
export function pastDayWarnings(stored: Trigger[], landed: ReadonlySet<string>, now: Date): string[] {
  const today = etDay(now);
  return stored.flatMap((t) => {
    if (!landed.has(t.id)) return [];
    const days = conditionsOf(t.predicate).flatMap((c) => {
      const day = namedDayOf(c);
      return day && day < today ? [day] : [];
    });
    return days.map((d) => `${dayWords(d)} has passed: "${sentenceOf(t)}" fires at the next check.`);
  });
}

/**
 * The buys and adds this call landed (`landed`, by id) that already hold at today's price, read as the trigger
 * check reads them, each with `tradeNowWarning`. Pure.
 */
export function tradeNowWarnings(stored: Trigger[], landed: ReadonlySet<string>, read: EvaluationContext): string[] {
  return stored
    .filter((t) => {
      if (!landed.has(t.id) || !BUYS.has(t.action)) return false;
      try {
        return conditionHolds(t, read);
      } catch {
        return false; // A condition that can't be read says nothing.
      }
    })
    .map(tradeNowWarning);
}

/** The chat's: its own triggers as #1050 sent them. It writes triggers from the owner's words, so it takes no playbook reference and no chart key. */
const chatSchema = schema.extend({
  add: z
    .array(triggerAddSchema(predicateInputSchema(), { playbook: z.enum(["WATCH"]).optional().describe("WATCH when this trigger is one of the stock's playbook's watch triggers, its prices from the chart. Moving the stock to another playbook takes those off; a trigger you write yourself stays. Leave it out on any other trigger.") }))
    .max(20)
    .optional()
    .describe(TRIGGER_EDITS.add),
  edit: z.array(editTriggerOpSchema).optional().describe(TRIGGER_EDITS.edit),
});

export type Add = z.infer<typeof schema>["add"] extends Array<infer A> | undefined ? A : never;
export type Edit = TriggerEdit;
type Ref = z.infer<typeof playbookTrigger>;
const isRef = (a: Add): a is Ref => typeof (a as Ref).playbook_trigger === "string";

/** Every key a condition names. */
function keysIn(p: unknown): string[] {
  if (!p || typeof p !== "object") return [];
  const c = p as { match?: string; conditions?: unknown[]; value?: unknown };
  return c.match === "all" && Array.isArray(c.conditions) ? c.conditions.flatMap(keysIn) : isChartKey(c.value) ? [c.value] : [];
}

/** What pricing an add reads: the stock, its playbook's templates (null when unread or none), and the chart, buy and sell price. */
export interface AddPricing {
  ticker: string;
  held: boolean;
  setupId: string | null;
  templates: Template[] | null;
  at: FillPrices;
  /** The triggers the principal wrote on the stock, and its direction: a playbook trigger never replaces one of them (#1003). */
  owners?: Trigger[];
  direction?: string | null;
  /** The stock's triggers: a playbook line already on it under another action is that line (`playbookLineKey`). */
  stored?: Trigger[];
  /** The stock's status, and the playbook it is on before this call: a watch's move reads both. */
  status?: string;
  onSetupId?: string | null;
  /** The stock's event date: a playbook line that reads it goes on only when there is one. */
  eventDate?: Date | null;
}

/**
 * A watch's move onto another playbook, as edit_triggers sends it to the save: the old playbook's lines off, each with
 * its reason, and the new one's on, priced from today's chart (`watchMoveWrites`). A line with no number today is left
 * off and named with why, as the Writer's save does (Dave, Dec 9: one rule for both); a buy left off says the stock
 * waits on the playbook with no buy line, and a buy now at the market is still the agent's to make. Refused only when
 * the playbook can't be read. Pure.
 */
export function watchMove(
  p: AddPricing,
  to: string,
): { add: Array<Record<string, unknown>>; remove: Array<{ id: string; reason: string }>; notWritten: string[]; templates: Template[] } | { refused: string } {
  const name = getSetup(to)?.words.name ?? to;
  if (!p.templates) return { refused: `Not moved: $${p.ticker}'s playbook stays ${playbookName(p.onSetupId)}. ${name} couldn't be read: ${PLAYBOOK_UNREAD}` };
  const w = watchMoveWrites(p.templates, p.stored ?? [], p.at.chart, p.eventDate ?? null);
  // The stock has no buy line after the move only when none of the new playbook's buys went on and none it kept is one.
  const kept = (p.stored ?? []).filter((t) => !w.remove.includes(t.id));
  const noBuy = w.notWritten.some((n) => n.action === "ENTER") && !w.add.some((t) => t.action === "ENTER") && !kept.some((t) => t.action === "ENTER");
  return {
    add: w.add,
    remove: w.remove.map((id) => ({ id, reason: `The old playbook's line: $${p.ticker} moved onto ${name}.` })),
    // Each of the new playbook's lines not written, and why: one with no number today, one beside a line of its kind.
    notWritten: [
      ...w.notWritten.map((n) => notWrittenLine(n.sentence, n.why)),
      ...(noBuy ? [`$${p.ticker} is on ${name} with no buy line: ${w.notWritten.some((n) => n.action === "ENTER" && n.why === NO_EVENT_DATE) ? "its buy reads the event date, and the stock has none" : "the chart doesn't give its price today"}.`] : []),
      ...w.besides.map((b) => `Kept ${sentenceOf(b.there)}; the playbook's ${sentenceOf(b.trigger as unknown as Trigger)} not written`),
    ],
    templates: p.templates,
  };
}

/** The refusal of a playbook that isn't on the stock's analyst's list (`analystPlaybookIds`), or null. */
async function playbookOffTheList(thesisId: string, setupId: string, ctx: ToolContext): Promise<string | null> {
  const thesis = await prisma.thesis.findUnique({ where: { id: thesisId }, select: { userId: true, researchRun: { select: { agentConfigId: true } } } });
  // A thesis the save can't find or doesn't own refuses the call itself.
  if (!thesis || thesis.userId !== ctx.userId) return null;
  const analystId = thesis.researchRun?.agentConfigId ?? ctx.analystId;
  if (!analystId) return null;
  const analyst = await prisma.agentConfig.findUnique({ where: { id: analystId }, select: { setupIds: true } });
  const own = analystPlaybookIds(analyst?.setupIds);
  if (!own.length || own.includes(setupId)) return null;
  return `setup_id ${setupId}: ${notTheAnalystsPlaybook([...own, NO_SETUP_FITS])}`;
}

/** True when an add names a playbook trigger or a key, so pricing has something to read. */
export const needsPricing = (adds: Add[]) => adds.some((a) => isRef(a) || keysIn((a as { predicate?: unknown }).predicate).length > 0);

/** The stock, its playbook, its position and (when a key or a reference needs it) the chart, read for priceAddsWith and priceEditsWith. */
async function loadPricing(args: { thesis_id: string; setup_id?: string }, ctx: ToolContext, needChart: boolean): Promise<{ p: AddPricing; stored: Trigger[] } | null> {
  const thesis = await prisma.thesis.findUnique({ where: { id: args.thesis_id }, select: { ticker: true, status: true, setupId: true, direction: true, triggers: true, userId: true, catalystDate: true, createdAt: true } });
  // A thesis the save can't find or doesn't own refuses the call itself.
  if (!thesis || thesis.userId !== ctx.userId) return null;
  const held = thesis.status === "HOLDING";
  const setupId = isNamedSetup(args.setup_id) ? args.setup_id : thesis.setupId;
  const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
  const floor = stored.find((t) => levelSlotOf(t, thesis.direction) === "FLOOR" && t.action === "EXIT");
  const position = held
    ? await positionsOfTheses([args.thesis_id]).then((linked) => prisma.position.findFirst({ where: { id: { in: [...linked.keys()] }, status: "OPEN" }, select: { avgCost: true }, orderBy: { openedAt: "desc" } })).catch(() => null)
    : null;
  // The chart is read with the stock's own lines: a gap key prices from the gap they were priced from, not the newest.
  const at: FillPrices = { chart: needChart ? await loadFillChart(thesis.ticker, linesOf({ triggers: stored, createdAt: thesis.createdAt })) : null, buy: position?.avgCost != null ? Number(position.avgCost) : null, sale: floor ? typedPriceOf(floor) : null };
  const templates = isNamedSetup(setupId) ? await loadPlaybook(ctx.accountId, setupId) : null;
  return { p: { ticker: thesis.ticker, held, setupId, templates, at, owners: stored.filter((t) => t.source === "PRINCIPAL"), direction: thesis.direction, stored, status: thesis.status, onSetupId: thesis.setupId, eventDate: thesis.catalystDate }, stored };
}

/**
 * Each edit as the save takes it: a price moved to a key is written as
 * today's number. For the Writer, a typed number on a price trigger comes back
 * with the fix: its schema can't tell a price's id from a %'s. Pure.
 */
export function priceEditsWith(edits: Edit[], p: Pick<AddPricing, "at">, stored: Trigger[], writer: boolean): { edits: Edit[]; refused: TriggerOpResult[] } {
  const out: Edit[] = [];
  const refused: TriggerOpResult[] = [];
  const refuse = (id: string, reason: string) => refused.push({ op: "edit", id, ok: false, text: `Edit trigger ${id}`, reason });
  for (const e of edits) {
    // A new condition with chart keys: code writes today's numbers, as for an add (g-edit-condition).
    const keys = keysIn(e.condition);
    if (keys.length) {
      const unknown = keys.filter((k) => !Object.hasOwn(PLACEHOLDERS, k));
      if (unknown.length) { refuse(e.id, `${unknown.join(", ")} isn't a key. The keys are ${Object.keys(PLACEHOLDERS).join(", ")}.`); continue; }
      const missing = (keys as Placeholder[]).filter((k) => fillValue(k, p.at) == null);
      if (missing.length) { refuse(e.id, `Not changed: ${missingKeys(missing, p.at)}. Use another key, or leave it.`); continue; }
      const condition = triggerPredicateSchema.safeParse(fillTemplate(e.condition as unknown as TemplatePredicate, (k) => fillValue(k, p.at)!));
      if (!condition.success) { refuse(e.id, condition.error.issues[0]?.message ?? "The condition can't be read."); continue; }
      out.push({ ...e, condition: condition.data } as Edit);
      continue;
    }
    if (typeof e.price === "string") {
      if (!Object.hasOwn(PLACEHOLDERS, e.price)) { refuse(e.id, `${e.price} isn't a key. The keys are ${Object.keys(PLACEHOLDERS).join(", ")}.`); continue; }
      const n = fillValue(e.price as Placeholder, p.at);
      if (n == null) { refuse(e.id, `Not moved: ${missingKeys([e.price as Placeholder], p.at)}. Use another key, or leave it.`); continue; }
      const { price: _price, ...rest } = e;
      void _price;
      out.push({ ...rest, value: n } as Edit);
      continue;
    }
    const target = stored.find((t) => t.id === resolveTriggerId(e.id, stored.map((s) => s.id)));
    const typed = editNumber(e as never);
    const typedPrice = writer && typed.value != null && (typed.unit == null || typed.unit === "level") && target ? typedPriceOf(target) : null;
    // The trigger's own price sent back is no new price: the edit is its other fields (its reason, its fire mode).
    if (typedPrice != null && typed.value === typedPrice) {
      const { value: _v, level: _l, ...rest } = e as Edit & { value?: number; level?: number };
      void _v;
      void _l;
      out.push(rest as Edit);
      continue;
    }
    if (typedPrice != null) {
      refuse(e.id, "A price is a chart key: send it in `value` ({swingLow}), or send a new `condition` on a line (sma50).");
      continue;
    }
    out.push(e);
  }
  return { edits: out, refused };
}

/**
 * Each add as the save takes it: a reference priced from the playbook, a key
 * written as today's number. One that can't be written comes back with why
 * and what to do instead; the rest go to the save. Pure.
 */
export function priceAddsWith(adds: Add[], p: AddPricing): { adds: unknown[]; edits: Edit[]; refused: TriggerOpResult[] } {
  const { ticker, held, setupId, templates, at } = p;
  const refs = templates ? playbookRefs(templates) : [];
  const out: unknown[] = [];
  // A reference to a playbook line already on the stock re-prices that trigger, by its id.
  const reprices: Edit[] = [];
  const there = lineThere(p.stored ?? []);
  const refused: TriggerOpResult[] = [];
  const refuse = (text: string, reason: string) => refused.push({ op: "add", id: "", ok: false, text, reason });
  for (const a of adds) {
    if (isRef(a)) {
      const ref = a.playbook_trigger.trim().toUpperCase();
      const text = `Added: ${ref}`;
      if (!isNamedSetup(setupId)) { refuse(text, `${ref} names a playbook trigger, and $${ticker}'s playbook is none. Name one with setup_id, or write the trigger yourself.`); continue; }
      if (!templates) { refuse(text, `${PLAYBOOK_UNREAD}. Write the trigger yourself.`); continue; }
      const found = refs.find((r) => r.ref === ref);
      if (!found) { refuse(text, `$${ticker}'s playbook (${getSetup(setupId)?.words.name ?? setupId}) has no ${ref}: its triggers are ${refs.map((r) => r.ref).join(", ") || "none"}.`); continue; }
      // The general rule, the same for every trigger (Dave, Dec 9): only what's impossible on this stock is refused, never which list it's on.
      const problem = actionProblem(found.template.action, { held });
      if (problem) { refuse(`Added: ${ref} · ${templateSentence(found.template)}`, problem); continue; }
      const priced = pricedTemplate(found.template, at);
      if ("missing" in priced) { refuse(`Added: ${ref} · ${templateSentence(found.template)}`, `Not written: ${missingKeys(priced.missing, at)}. Write the trigger yourself with a price from the chart, or leave it.`); continue; }
      // The line already on the stock under another action is that line, kept (CSCO's pivot look, written before it became a sale).
      const key = playbookLineKey(priced.trigger as unknown as Trigger);
      const asWritten = key ? p.stored?.find((t) => playbookLineKey(t) === key && t.action !== priced.trigger.action) : undefined;
      if (asWritten) { refuse(`Added: ${ref} · ${sentenceOf({ ...priced.trigger, id: "" } as Trigger)}`, `$${ticker} already has ${ref} as "${sentenceOf(asWritten)}": that is this line. Change it by its id if you'd change it.`); continue; }
      // A playbook trigger never replaces one the principal wrote (its line's place on the stock, or the price slot it would take).
      const asTrigger = { ...priced.trigger, id: "" } as Trigger;
      const his = p.owners?.length ? (lineThere(p.owners)(asTrigger) ?? collision(p.owners, asTrigger, p.direction ?? null)) : undefined;
      if (his) { refuse(`Added: ${ref} · ${sentenceOf({ ...priced.trigger, id: "" } as Trigger)}`, `The owner wrote ${sentenceOf(his)} on $${ticker}, and ${ref} would replace it: theirs stays. A trigger the owner set is theirs: you may only tighten their stop, by its id with your reason; say any other change in your note.`); continue; }
      const rationale = a.rationale?.trim() || priced.trigger.rationale;
      // The playbook keeps one of each of its lines on a stock: its line already there (in its place, as the
      // playbook block reads it) gets today's price, the same trigger. After the buy re-sends every line after a fill.
      const onIt = there(asTrigger);
      if (onIt) {
        reprices.push({ id: onIt.id, condition: priced.trigger.predicate as When, rationale, ...(priced.trigger.fireMode ? { fire_mode: priced.trigger.fireMode } : {}) });
        continue;
      }
      out.push({ ...priced.trigger, rationale });
      continue;
    }
    const keys = keysIn(a.predicate);
    if (!keys.length) { out.push(a); continue; }
    const text = `Added: ${sentenceOf(a as unknown as Trigger)}`;
    const unknown = keys.filter((k) => !Object.hasOwn(PLACEHOLDERS, k));
    if (unknown.length) { refuse(text, `${unknown.join(", ")} isn't a key. The keys are ${Object.keys(PLACEHOLDERS).join(", ")}; or write the number.`); continue; }
    const missing = (keys as Placeholder[]).filter((k) => fillValue(k, at) == null);
    if (missing.length) { refuse(text, `Not written: ${missingKeys(missing, at)}. Write the number from the chart instead, or leave it.`); continue; }
    const predicate = triggerPredicateSchema.safeParse(fillTemplate(a.predicate as unknown as TemplatePredicate, (k) => fillValue(k, at)!));
    if (!predicate.success) { refuse(text, predicate.error.issues[0]?.message ?? "The condition can't be read."); continue; }
    out.push({ ...a, predicate: predicate.data });
  }
  return { adds: out, edits: reprices, refused };
}

/** A playbook's name for one of its lines (W1, H2), as the playbook lists them (`playbookRefs`). */
const PLAYBOOK_LABEL = /^[WH]\d+$/i;

/**
 * An edit or a removal that names a playbook's label (W1, H2) where the trigger's id goes: a label is the playbook's
 * name for a line, never a trigger on the stock, so the op can't land. Each is refused with the id of the stock's
 * trigger that came from that line, or says the stock has none from it.
 * `byRef`: the call's adds take a playbook line by its label. Pure.
 */
export function labelsAsIds(
  ops: ReadonlyArray<{ op: "edit" | "remove"; id: string }>,
  p: { ticker: string; setupId: string | null; templates: Template[] | null; stored: Trigger[]; byRef: boolean },
): TriggerOpResult[] {
  const short = shortIds(p.stored.map((t) => t.id));
  const named = (t: Trigger) => `${short.get(t.id) ?? t.id} ("${sentenceOf(t)}")`;
  const ids = p.stored.length ? ` Its triggers are ${p.stored.map(named).join("; ")}.` : ` It has no triggers of its own.`;
  const refs = p.templates ? playbookRefs(p.templates) : [];
  return ops.flatMap(({ op, id }) => {
    if (!PLAYBOOK_LABEL.test(id.trim()) || p.stored.some((t) => t.id === id)) return [];
    const ref = id.trim().toUpperCase();
    const label = `${ref} is a playbook's name for one of its lines, not a trigger id`;
    const refuse = (reason: string): TriggerOpResult => ({ op, id, ok: false, text: `${op === "edit" ? "Edit" : "Remove"} trigger ${id}`, reason });
    if (!isNamedSetup(p.setupId)) return [refuse(`${label}, and $${p.ticker} has no playbook.${ids}`)];
    if (!p.templates) return [refuse(`${label}. ${PLAYBOOK_UNREAD}, so which trigger came from ${ref} can't be said.${ids}`)];
    const found = refs.find((r) => r.ref === ref);
    if (!found) return [refuse(`${label}, and $${p.ticker}'s playbook (${getSetup(p.setupId)?.words.name ?? p.setupId}) has no ${ref}: its lines are ${refs.map((r) => r.ref).join(", ") || "none"}.${ids}`)];
    const line = found.template as unknown as Trigger;
    const there = p.stored.find((t) => t.playbook === found.template.writtenOn && triggerSlot(t) === triggerSlot(line)) ?? lineThere(p.stored)(line);
    const words = `${ref} is the playbook's name for its line "${templateWords(found.template)}", not a trigger id`;
    if (there) return [refuse(`${words}. On $${p.ticker} that line is trigger ${named(there)}: send ${short.get(there.id) ?? there.id} as the id.`)];
    return [refuse(`${words}, and $${p.ticker} has no trigger from it.${ids}${p.byRef ? ` To put it on, add it by its reference (playbook_trigger "${ref}").` : ""}`)];
  });
}

/** The edits and removals of this call that name a playbook's label for an id, each refused with the right id (`labelsAsIds`). */
async function labelRefusals(args: EditArgs, ctx: ToolContext): Promise<TriggerOpResult[]> {
  const ops = [...((args.edit ?? []) as Edit[]).map((e) => ({ op: "edit" as const, id: e.id })), ...(args.remove ?? []).map((r) => ({ op: "remove" as const, id: r.id }))];
  if (!ops.some((o) => PLAYBOOK_LABEL.test(o.id.trim()))) return [];
  const thesis = await prisma.thesis.findUnique({ where: { id: args.thesis_id }, select: { ticker: true, setupId: true, triggers: true, userId: true } });
  // A thesis the save can't find or doesn't own refuses the call itself.
  if (!thesis || thesis.userId !== ctx.userId) return [];
  const stored = parseTriggersResilient(thesis.triggers).triggers as Trigger[];
  const templates = isNamedSetup(thesis.setupId) ? await loadPlaybook(ctx.accountId, thesis.setupId) : null;
  return labelsAsIds(ops, { ticker: thesis.ticker, setupId: thesis.setupId, templates, stored, byRef: pricesFromTheChart(ctx) });
}

/**
 * What the model reads of edit_triggers' reply: the answer without the stock card, and the playbook a stock moved onto
 * as text after it, its lines one a line, not one escaped string inside the answer (ER-150).
 */
function editTriggersForModel(result: ToolResult<unknown>): unknown {
  const r = withoutCard(result);
  const data = r.ok ? (r.data as Record<string, unknown> | null) : null;
  if (!data || typeof data.playbook !== "string") return r;
  const { playbook, ...rest } = data;
  return `${JSON.stringify({ ...r, data: rest })}\n\n${playbook}`;
}

type EditArgs = z.infer<typeof schema>;

/**
 * The call: every rule runs in the save (`saveThesis`). `ownersYes`: the owner approved this call in his chat, so what
 * his setting keeps for him lands as his yes (lib/agent/owners-yes.ts). A check-only call (`ctx.dryRun`) returns the
 * save's per-op results before anything is written.
 */
async function editTheTriggers(args: EditArgs, ctx: ToolContext, ownersYes: boolean) {
  if (!args.add?.length && !args.edit?.length && !args.remove?.length && args.setup_id === undefined) {
    const message = "Nothing to change: send at least one trigger in add, edit (by id) or remove (by id), or the playbook in setup_id.";
    return { summary: message, data: { ok: false, error: "no_trigger_ops", message }, sources: [] };
  }
  // The playbook is one of the analyst's, as the Writer's is (submitThesisInput): the owner's Setups setting.
  if (isNamedSetup(args.setup_id)) {
    const off = await playbookOffTheList(args.thesis_id, args.setup_id, ctx);
    if (off) return { summary: off, data: { ok: false, error: "not_the_analysts_playbook", message: off }, sources: [] };
  }
  const writer = pricesFromTheChart(ctx);
  // A playbook's label sent where a trigger's id goes is refused with the stock's trigger from that line.
  const asLabels = await labelRefusals(args, ctx);
  const labelled = new Set(asLabels.map((r) => r.id));
  const edits = ((args.edit ?? []) as Edit[]).filter((e) => !labelled.has(e.id));
  const keyedEdit = edits.some((e) => typeof e.price === "string" || keysIn(e.condition).length > 0);
  const moving = isNamedSetup(args.setup_id);
  const needChart = needsPricing(args.add ?? []) || keyedEdit || moving;
  const loaded = needChart || (writer && edits.some((e) => editNumber(e as never).value != null)) ? await loadPricing(args, ctx, needChart) : null;
  // The move on a watch (expert review 1.16-5): the playbook choice does what it does on a stock we hold. The old
  // playbook's lines come off and the new one's go on, priced from today's chart, by the Writer's own rule
  // (watchMoveWrites). A line code can't price today is left off and named, as the Writer's save does.
  const move = loaded && moving && loaded.p.status === "WATCHING" && loaded.p.onSetupId !== args.setup_id ? watchMove(loaded.p, args.setup_id!) : null;
  if (move && "refused" in move) return { summary: move.refused, data: { ok: false, error: "move_not_read", message: move.refused }, sources: [] };
  const addsPriced = loaded ? priceAddsWith(args.add ?? [], loaded.p) : { adds: args.add ?? [], edits: [] as Edit[], refused: [] };
  const editsPriced = loaded ? priceEditsWith([...edits, ...addsPriced.edits], loaded.p, loaded.stored, writer) : { edits, refused: [] };
  // The floor is After the buy's to leave by its instructions, not by a block (expert review 5.6, 4.2-10); only the owner lowers one (the ratchet, ops.ts).
  const priced = [...(move?.add ?? []), ...addsPriced.adds];
  // A line the move takes off: the agent's own removal of it is the move's, and an edit of it can't land.
  const moveOff = new Set(move?.remove.map((r) => r.id) ?? []);
  const offByMove = (ref: string) => moveOff.has(resolveTriggerId(ref, moveOff));
  const removes = (args.remove ?? []).filter((r) => !offByMove(r.id) && !labelled.has(r.id));
  const editsKept = editsPriced.edits.filter((e) => !offByMove((e as { id: string }).id));
  const offRefused = editsPriced.edits
    .filter((e) => offByMove((e as { id: string }).id))
    .map((e) => ({ op: "edit" as const, id: (e as { id: string }).id, ok: false, text: `Edit trigger ${(e as { id: string }).id}`, reason: "It is the old playbook's line, and it comes off with the move." }));
  const refused = [...asLabels, ...addsPriced.refused, ...editsPriced.refused, ...offRefused];
  const nothingElse = !priced.length && !editsKept.length && !removes.length && args.setup_id === undefined;
  if (refused.length && nothingElse) {
    return { summary: `No trigger change: ${refused.map((r) => r.reason).join(" ")}`, data: { ok: false, error: "not_written", message: refused.map((r) => `${r.text} — ${r.reason}`).join(" "), trigger_ops: refused } };
  }
  // On a trigger run the fire's price stands in when the quote fails.
  const saved = await saveThesis(
    {
      thesis_id: args.thesis_id,
      trigger_id: ctx.runStock?.triggerId || undefined,
      add_triggers: priced as never,
      edit_triggers: editsKept as never,
      remove_trigger_ids: removes.map((r) => r.id),
      // The old playbook's lines come off as the playbook's, the way the Writer's save takes them off.
      ...(move?.remove.length ? { playbook_off_ids: move.remove.map((r) => r.id) } : {}),
      setup_id: args.setup_id,
    },
    ctx,
    {
      removeReasons: Object.fromEntries([...(move?.remove ?? []), ...removes].flatMap((r) => (r.reason?.trim() ? [[r.id, r.reason.trim()]] : []))),
      ...(move ? { watchMove: { off: move.remove.map((r) => r.id), notWritten: move.notWritten } } : {}),
      ownersYes,
    },
  );
  const data = saved.data as Record<string, unknown>;
  const ops = refused.length ? { trigger_ops: [...refused, ...(Array.isArray(data.trigger_ops) ? data.trigger_ops : [])] } : {};
  // A check-only call: the save's per-op results, nothing written and nothing read for the reply.
  if (ctx.dryRun) return { ...saved, data: { ...data, ...ops } };
  // The stock's triggers against the price, as the save left them: every run reads the same facts.
  const now = data.ok === false ? null : await readNow(args.thesis_id, ctx, [], "all").catch(() => null);
  // With no price, the bare sentences: the agent's copy has no card to fall back on (thesis-reply.ts).
  const said = now
    ? triggersNow({ ticker: now.ticker, status: now.status, direction: now.direction, triggers: now.stored, read: now.read })
    : data.ok === false
      ? []
      : await triggersNowFor(args.thesis_id, ctx);
  // The line the owner reads names each refused edit beside what landed (expert review 4.1: MU, Dec 1, the floor cut
  // to $650 was refused and the line named only the review that landed).
  const refusedLines = data.ok === false ? [] : refusedTriggerOps({ trigger_ops: [...refused, ...(Array.isArray(data.trigger_ops) ? data.trigger_ops : [])] }).map(refusedOpLine);
  // A buy or add that landed already true says what it does next (expert review 4.2-9).
  const landed = new Set((Array.isArray(data.trigger_ops) ? (data.trigger_ops as TriggerOpResult[]) : []).filter((r) => r.ok && r.op !== "remove").map((r) => r.id));
  const warned = now && landed.size ? [...tradeNowWarnings(now.stored, landed, now.read), ...pastDayWarnings(now.stored, landed, new Date())] : [];
  const summary = [saved.summary, ...refusedLines.map((l) => (/[.!?]$/.test(l) ? l : `${l}.`)), ...warned].join(" ");
  // Each trigger the reply names by the short id the agent is shown (short-id.ts), among the stock's triggers as saved.
  const reply: Record<string, unknown> = { ...data, ...ops };
  // The playbook a watch moved onto, as a run on the stock reads it: the reply gives it whole, as on a holding. The
  // agent just picked it and writes the stock's triggers from it (ER-150: the reply is the point).
  if (move && data.ok !== false && now) {
    const overrides = await loadSetupOverrides(ctx.accountId);
    const setup = getSetup(args.setup_id!, overrides);
    if (setup) reply.playbook = stockPlaybookText(now.ticker, setup, move.templates);
  }
  if (now && Array.isArray(reply.trigger_ops)) {
    const list = reply.trigger_ops as TriggerOpResult[];
    const short = shortIds([...now.stored.map((t) => t.id), ...list.map((r) => r.id)]);
    reply.trigger_ops = list.map((r) => (r.id ? { ...r, id: short.get(r.id) ?? r.id } : r));
  }
  if (!refused.length && !said.length && !refusedLines.length && !warned.length) return { ...saved, data: reply };
  return { ...saved, summary, data: { ...reply, ...(said.length ? { now: said } : {}), ...(warned.length ? { trades_now: warned } : {}) } };
}

/**
 * "Take off EME's "Stop watching if below $575"?": each move the owner's yes lets through, as his question, an edit
 * with the sentence its trigger would read (`saved`, describe.ts's sentence before its fire and reason).
 */
export function askLine(ticker: string, his: ReadonlyArray<Pick<TriggerOpResult, "op" | "text" | "saved">>): string {
  const off = his.filter((r) => r.op === "remove").map((r) => `"${r.text.replace(/^Removed: /, "")}"`);
  const reads = (r: Pick<TriggerOpResult, "saved">) => r.saved?.split(" · when it fires: ")[0];
  const other = his.filter((r) => r.op !== "remove").map((r) => `${ticker}: ${r.text}${reads(r) ? `, to read "${reads(r)}"` : ""}`);
  const line = [...(off.length ? [`take off ${ticker}'s ${off.join(" and ")}`] : []), ...other].join("; ");
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}?`;
}

/**
 * The question for the owner when his setting keeps a move of this call for him: the call checked as it would land
 * on his yes (a dry run, nothing written), and the moves only his yes lets through, each in words, with the agent's
 * reasons for them. Null when none needs it: a call refused for anything else gets the tool's own refusal.
 */
async function askTheOwner(args: EditArgs, ctx: ToolContext): Promise<OwnersAsk | null> {
  const checked = await editTheTriggers(args, { ...ctx, dryRun: true }, true);
  const data = (checked.data ?? {}) as { ticker?: unknown; trigger_ops?: unknown };
  const his = (Array.isArray(data.trigger_ops) ? (data.trigger_ops as TriggerOpResult[]) : []).filter((r) => r.ok && r.ownersYes);
  if (his.length === 0 || typeof data.ticker !== "string") return null;
  const ids = his.map((r) => r.id);
  const reasons = [
    ...(args.remove ?? []).filter((r) => ids.includes(resolveTriggerId(r.id, ids))).map((r) => r.reason),
    ...((args.edit ?? []) as Edit[]).filter((e) => ids.includes(resolveTriggerId(e.id, ids))).map((e) => e.rationale),
  ].flatMap((r) => (typeof r === "string" && r.trim() ? [r.trim()] : []));
  const why = [...new Set(reasons)].map((r) => (/[.!?]$/.test(r) ? r : `${r}.`)).join(" ");
  return { ask: askLine(data.ticker, his), ...(why ? { why } : {}) };
}

export const editTriggers = withReplyLines(defineTool({
  description:
    "Adds, changes or removes a stock's triggers. The reply says which changes were made and which were refused and why (a refused one leaves the rest in place), " +
    "then lists every trigger on the stock against today's price: how far away each is, which are already true, and whether a watch has no buy left or a holding has no working floor. " +
    "A trigger the owner set is theirs: any change to it is refused, except raising their stop while the owner's setting keeps floors from going down, and it stays theirs. " +
    "When a change is refused, keep the trigger and say what you'd change in your note. In the owner's chat, a change his setting keeps for him (taking off or loosening a stop or a Stop watching line) asks him to approve it instead of being refused: make the call, never tell him to do it on the stock's sheet.",
  schema,
  // A trigger run, the Writer and After the buy edit their own stock (tactical-run.ts, run-thesis-writer.ts, after-buy-run.ts). The playbook is named by the morning run, the chat
  // and After the buy, which files the holding under the playbook its buy was, and a trigger run, whose review may move a watch onto the way it sees
  // (expert review 1.16-5); the Writer names it in its save.
  // Every agent run prices from the chart (keyedSchema); the chat types the owner's prices (chatSchema).
  schemaFor: (ctx) =>
    !pricesFromTheChart(ctx) ? (ctx.runStock ? chatSchema.omit({ thesis_id: true, setup_id: true }) : chatSchema) : ctx.runStock ? (ctx.runMode === "THESIS_WRITER" ? writerSchema : stockRunSchema) : keyedSchema,
  fromRun: (ctx) => (ctx.runStock ? { thesis_id: ctx.runStock.thesisId } : null),
  ui: "tool-ui" as const,
  gateLog: "edit_triggers",
  // The card is the chat's screen's; the agent reads the reply and the triggers against the price (expert review 4.3-1).
  forModel: editTriggersForModel,
  progressLabel: () => "Editing triggers",
  // His setting keeps some moves for him; in his chat the call asks him first (define-tool.ts, owners-yes.ts).
  ownersYes: askTheOwner,
  execute: async (args, ctx, call) => editTheTriggers(args, ctx, call?.ownersYes === true),
}));
