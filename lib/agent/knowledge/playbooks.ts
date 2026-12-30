/**
 * playbooks.ts — an account's playbooks: per setup, the stored list of
 * trigger templates Settings → Playbook shows. Unseeded, an account has the
 * catalog's (./playbook-templates); seeded (`Account.playbooksSeededAt`), its
 * own list is the whole truth, an empty one included. The loader is
 * ./load-playbook (prisma); this file is pure.
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { triggerSchema } from "@/lib/agent/triggers/schema";
import { MEASURES, actionProblem, refusalOf, sentenceOf, shapeOf } from "@/lib/agent/triggers/condition";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { playbookLineKey, triggerSlot } from "@/lib/agent/triggers/condition/slot";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { TriggerOp } from "@/lib/agent/triggers/ops";
import { fireModeLabel } from "@/lib/agent/triggers/fire-mode";
import { fireDateLabel, firstFireDate } from "@/lib/agent/triggers/fire-date";
import { TRIGGER_LIST_NAME, WRITTEN_ON, type Template, type WrittenOn } from "./playbook-templates";
import { BREAKOUT_EXPECTED_PCT, CHASE_LIMIT_PCT, NO_PLAYBOOK, expectsWords, PLACEHOLDERS, PLACEHOLDER_NAMES, SETUPS, closestAtrOf, fillTemplate, floorOf, isFloorTemplate, playbookTitle, templatePlaceholders, triggersReadEventDate, type Placeholder, type Setup, type TemplatePredicate } from "./setups";
import type { When } from "@/lib/agent/triggers/condition";
import type { PriceStructure, PriceStructureInput } from "@/lib/market-data/price-structure";
import { autoStopPrice } from "@/lib/agent/position-sizing";
import { parseTriggersResilient, triggerInputSchema } from "@/lib/agent/triggers/schema";
import { levelSlotOf, typedPricesOf } from "@/lib/agent/triggers/price-levels";
import { etDay } from "@/lib/agent/triggers/condition/read";
import { normalDays } from "@/lib/agent/triggers/distance";

/** A template: a stored trigger's own fields, a condition that may name a chart level, and when it is written. */
const floorSchema = z.object({
  line: z.union([z.object({ key: z.string().regex(/^\{\w+\}$/) }), z.object({ atrUnderBuyAverage: z.literal(true) })]),
  closestAtr: z.number().min(0).max(5),
});

export const templateSchema = triggerSchema
  .pick({ action: true, rationale: true, fireMode: true, trimPct: true })
  .extend({ predicate: z.unknown(), writtenOn: z.enum(WRITTEN_ON), floor: floorSchema.optional() })
  .superRefine((t, ctx) => {
    const refuse = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!shapeOf(t.predicate)) return refuse(refusalOf(t.predicate) ?? "Not a condition.");
    const marks = templatePlaceholders(t.predicate as TemplatePredicate);
    const unknown = marks.find((m) => !Object.hasOwn(PLACEHOLDERS, m));
    if (unknown) return refuse(`${unknown} isn't a chart level a template can name: ${Object.keys(PLACEHOLDERS).join(", ")}.`);
    if (t.writtenOn === "FILL" && marks.length) return refuse("A fill template is written as listed. A number that depends on the chart or the buy belongs on a trigger that comes with the buy.");
    const problem = refusalOf(fillTemplate(t.predicate as TemplatePredicate, () => 1)) ?? actionProblem(t.action, { held: t.writtenOn !== "WATCH" });
    if (problem) refuse(problem);
  });

/** One playbook's stored list, keeping the templates that still parse. */
function parseList(raw: unknown): Template[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((t) => {
    const one = templateSchema.safeParse(t);
    return one.success ? [one.data as Template] : [];
  });
}

/** A playbook's templates for an account: its own list once seeded, else the catalog's. */
export function playbookTemplates(account: { playbooks: unknown; playbooksSeededAt: Date | null } | null, setupId: string): Template[] {
  const catalog = SETUPS.find((s) => s.id === setupId)?.triggers ?? [];
  if (!account?.playbooksSeededAt) return catalog;
  const stored = account.playbooks && typeof account.playbooks === "object" ? (account.playbooks as Record<string, unknown>)[setupId] : undefined;
  return parseList(stored);
}

export const PLAYBOOK_UNREAD = "The playbook couldn't be read, so none of its triggers were written";

/** A template's condition as an agent writes it: an average or a high a measure reads in place of a number goes in `value`. */
export function asWritten(p: TemplatePredicate | When): unknown {
  if ("match" in p) return { match: p.match, conditions: p.conditions.map(asWritten) };
  const { variable, ...rest } = p;
  return variable && MEASURES[p.watch]?.variables?.mode === "replace" ? { ...rest, value: variable } : p;
}

/** A playbook's triggers by reference: W1, W2… its watch triggers; H1, H2… a holding's (those that come with the buy, then those written at the fill). */
export function playbookRefs(templates: Template[]): Array<{ ref: string; template: Template }> {
  const watch = templates.filter((t) => t.writtenOn === "WATCH").map((template, i) => ({ ref: `W${i + 1}`, template }));
  const held = [...templates.filter((t) => t.writtenOn === "PROPOSAL"), ...templates.filter((t) => t.writtenOn === "FILL")];
  return [...watch, ...held.map((template, i) => ({ ref: `H${i + 1}`, template }))];
}

/** A template's trigger as one sentence, each key followed by its name ("Buy if above {pivot} (the base's high)"). */
export function templateSentence(t: Template): string {
  return sentenceOf(t as unknown as Trigger).replace(/\{[A-Za-z0-9]+\}/g, (m) => (PLACEHOLDER_NAMES[m as Placeholder] ? `${m} (${PLACEHOLDER_NAMES[m as Placeholder]})` : m));
}

/** A template's trigger as one sentence in words, each key by its name ("Buy if above the base's high"): what a line left off the stock says. */
export function templateWords(t: Template): string {
  return sentenceOf(t as unknown as Trigger).replace(/\{[A-Za-z0-9]+\}/g, (m) => PLACEHOLDER_NAMES[m as Placeholder] ?? m);
}

/** A playbook line code didn't write on the stock, and why, in words: the Activity line and the tool's reply alike. */
export function notWrittenLine(sentence: string, why: string): string {
  return `The playbook's "${sentence}" is not on the stock, because ${why}.`;
}

/**
 * One of a playbook's lists of triggers, for an agent's prompt: one line each,
 * its reference, its sentence with each key, and its reason; then where each
 * key comes from. Code prices a key from the chart when the trigger is written.
 */
export function playbookTriggerText(templates: Template[] | null, on: WrittenOn): string[] {
  if (templates == null) return ["The playbook couldn't be read: write no trigger from it."];
  const mine = playbookRefs(templates).filter((r) => r.template.writtenOn === on);
  if (!mine.length) return [`${TRIGGER_LIST_NAME[on]}: none.`];
  return [`${TRIGGER_LIST_NAME[on]}:`, ...mine.map(refLine), ...keysLine(mine)];
}

/** One playbook trigger as an agent's prompt lists it: its reference, its sentence with each key, and its reason. */
const refLine = ({ ref, template: t }: { ref: string; template: Template }) => `- ${ref} · ${templateSentence(t)}${t.fireMode ? ` (${fireModeLabel(t.fireMode, t.action)})` : ""} — ${t.rationale}`;

/** Where each key the listed triggers name comes from. */
function keysLine(refs: Array<{ template: Template }>): string[] {
  const marks = [...new Set(refs.flatMap((r) => templatePlaceholders(r.template.predicate)))] as Placeholder[];
  return marks.length ? [`Where each key comes from: ${marks.map((m) => `${m} is ${PLACEHOLDERS[m]}`).join("; ")}.`] : [];
}

/** The playbook's own floor: "Sell if below {sellPrice}", the sale the buy names. */
export const isTheFloorTemplate = isFloorTemplate;

/**
 * A playbook in a line: its name and id, then what it is. It is the first line of its one text (`playbookText`), and
 * the line a run reads for a playbook it isn't given in full (another analyst's, the library's list). Pure.
 */
export function playbookLine(setup: Pick<Setup, "id" | "words">): string {
  return `${playbookTitle(setup)}: ${setup.words.about}`;
}

/** How to read a playbook, its line in the one text. */
export function howToReadLines(setup: Pick<Setup, "words">): string[] {
  return setup.words.howToRead.length ? [`How to read it: ${setup.words.howToRead.join("; ")}`] : [];
}

/**
 * A playbook, as every run reads it (expert review 1.16-6): one text, the same wherever it is read, as Settings →
 * Playbook shows it, and the same shape for every playbook (Dave, Dec 9: a playbook is its words and its triggers).
 * What it is and what a buy expects, what qualifies, how to read it, its rules, then its lines for a stock we watch and
 * for a stock we hold, each by its reference, and where each key comes from. A Review trigger's
 * reason can name the playbook the stock moves onto, read from the index, or in full on demand. What differs between runs is which playbooks a run gets, never how one reads. Read for one stock, the lines
 * for where the stock is are each marked on it or not (`onStockBySlot`). Pure.
 */
export function playbookText(setup: Setup, templates: Template[] | null, read: PlaybookRead = {}): string {
  const w = setup.words;
  const expects = expectsWords(w.expects);
  const shown: Array<{ ref: string; template: Template }> = [];
  const words = [
    playbookLine(setup),
    ...(expects ? [`What it expects: a buy expects ${expects}`] : []),
    ...(w.qualifies.length ? [`What qualifies a buy: ${w.qualifies.join("; ")}`] : []),
    ...howToReadLines(setup),
    ...(w.rules.length ? [`Its rules: ${w.rules.join("; ")}`] : []),
  ];
  if (templates == null) return [...words, "The playbook couldn't be read: write no trigger from it."].join("\n");
  const refs = playbookRefs(templates);
  const side = (held: boolean): string[] => {
    const on: WrittenOn[] = held ? ["PROPOSAL", "FILL"] : ["WATCH"];
    const mine = refs.filter((r) => on.includes(r.template.writtenOn));
    const whose = held ? "a stock we hold" : "a stock we watch";
    const marked = read.stock && read.stock.held === held ? read.stock.mark : null;
    if (!mine.length) return marked ? [`Its lines for ${whose}: none.`] : [];
    shown.push(...mine);
    const line = (r: { ref: string; template: Template }) => {
      if (!marked) return refLine(r);
      const there = marked(r.template);
      const same = there != null && there === sentenceOf(r.template as unknown as Trigger);
      return `${refLine(r)}${/[.!?]$/.test(r.template.rationale ?? "") ? "" : "."} ${there ? (same ? "On the stock." : `On the stock: ${there}.`) : "Not on it."}`;
    };
    return [marked ? `Its lines for ${whose}, each marked on the stock or not:` : `Its lines for ${whose}:`, ...mine.map(line)];
  };
  return [...words, ...side(false), ...side(true), ...keysLine(shown)].join("\n");
}

/** How a playbook is read: for one stock, its lines for where the stock is each marked on it or not. */
export interface PlaybookRead {
  stock?: { held: boolean; mark: LineOnStock };
}

/** The stock, as its playbook's lines are marked against it. */
export interface PlaybookStock {
  ticker: string;
  /** A stock we hold reads its playbook's lines for a holding; any other its lines for a watch. */
  held: boolean;
  /** Its own triggers, as stored. */
  triggers: unknown;
}

/** The stock's own line in a playbook line's place, as a sentence; null when it has none there. */
export type LineOnStock = (t: Template) => string | null;

/**
 * The stock's trigger in a playbook line's place: one in its slot, as the save and the fill find it
 * (triggerSlot), else the line itself under another action (`playbookLineKey`: CSCO's pivot line written as a
 * Review before it became a sale). Pure.
 */
export function lineThere(stored: Trigger[]): (t: Trigger) => Trigger | undefined {
  const bySlot = new Map(stored.map((t) => [triggerSlot(t), t]));
  const byLine = new Map(stored.flatMap((t) => {
    const k = playbookLineKey(t);
    return k ? [[k, t] as const] : [];
  }));
  return (t) => {
    const k = playbookLineKey(t);
    return bySlot.get(triggerSlot(t)) ?? (k ? byLine.get(k) : undefined);
  };
}

/** A line is on the stock when the stock has a trigger in its place (`lineThere`). */
export function onStockBySlot(triggers: unknown): LineOnStock {
  const there = lineThere(parseTriggersResilient(triggers ?? []).triggers as Trigger[]);
  return (t) => {
    const hit = there(t as unknown as Trigger);
    return hit ? sentenceOf(hit) : null;
  };
}

/**
 * The stock's playbook, one block (expert review 2.5-1): its one text (`playbookText`), its lines for where the stock
 * is (a holding's or a watch's) each marked on the stock or not (`onStockBySlot`; a replay whose recording kept only
 * sentences hands its own match). The stock's own line is said only where it reads differently from the playbook's (a
 * priced key): the same sentence twice told the run nothing (expert review F1-28). A stock with no playbook says so
 * under the same heading, in the one word (`NO_PLAYBOOK`, ER-150).
 */
export function stockPlaybookText(
  stock: PlaybookStock,
  setup: Setup | null,
  templates: Template[] | null,
  onStock: LineOnStock = onStockBySlot(stock.triggers),
): string {
  const T = stock.ticker.toUpperCase();
  return [`## $${T}'s playbook`, setup ? playbookText(setup, templates, { stock: { held: stock.held, mark: onStock } }) : NO_PLAYBOOK].join("\n");
}

/**
 * A holding's lines from its old playbook, the ones that come off when its playbook changes (g-who-moves,
 * g-csco-wrong-playbook): each written from a playbook's lines for a holding (`playbook` PROPOSAL or FILL). The floor
 * stays, because it came with the buy and only the owner lowers it; a line the owner wrote stays; a line an agent wrote
 * with no playbook behind it stays. Pure.
 */
export function holdingLinesOff(stored: Trigger[], direction: string | null): Trigger[] {
  return stored.filter(
    (t) => (t.playbook === "PROPOSAL" || t.playbook === "FILL") && t.source !== "PRINCIPAL" && !(t.action === "EXIT" && levelSlotOf(t, direction) === "FLOOR"),
  );
}

/**
 * The switch, as one line on the stock's Activity: from which playbook to which, how many lines came off and went
 * on, the floor that stayed, and any old line that couldn't come off: a sale stays while the owner's "Agents can
 * only tighten a stop" is on, and only the owner removes it (the second read of #1320). Pure.
 */
export function playbookSwitchLine(s: { from: string | null | undefined; to: string | null; off: number; on: number; floor: string | null; stayed?: string[]; watch?: boolean }): string {
  const name = (id: string | null | undefined) => (id && SETUPS.find((x) => x.id === id)?.words.name) || null;
  const from = name(s.from);
  const to = name(s.to);
  const lines = (n: number) => `${n} line${n === 1 ? "" : "s"}`;
  const head = `Playbook now ${to ?? NO_PLAYBOOK}${from ? `, was ${from}` : ""}`;
  const moved = [s.off ? `${lines(s.off)} of the old playbook's came off` : null, s.on ? `${lines(s.on)} of ${to}'s went on` : null].filter(Boolean).join("; ");
  const stayed = s.stayed?.length ? ` Still on it from the old playbook, and only the owner can remove it: ${s.stayed.map((x) => `"${x}"`).join(", ")}.` : "";
  const floor = s.watch ? "" : ` ${s.floor ? `The floor stays: ${s.floor}.` : "The stock has no floor."}`;
  return `${head}${moved ? `: ${moved}` : ""}.${floor}${stayed}`;
}

/** True when a playbook's lines for a holding name a chart key, so writing them reads the chart. */
export const holdingLinesNeedTheChart = (templates: Template[] | null) =>
  (templates ?? []).some((t) => t.writtenOn !== "WATCH" && !isTheFloorTemplate(t) && templatePlaceholders(t.predicate).length > 0);

/**
 * A new playbook's lines for a holding, as a switch writes them: each that comes with the buy and each written at the
 * fill, priced from today's chart, our cost and the floor (`pricedTemplate`), except the playbook's own floor (the
 * stock keeps the one it has). A line whose kind the stock already holds is not written beside it, and one whose key
 * has no number today is not written; `notWritten` says which and why. A playbook that couldn't be read writes nothing
 * and says so. Pure.
 */
export function holdingLineOps(templates: Template[] | null, stored: Trigger[], at: FillPrices, mintId: () => string = randomUUID): { ops: TriggerOp[]; notWritten: Array<{ op: "kept"; id: string; text: string }> } {
  if (templates == null) return { ops: [], notWritten: [{ op: "kept", id: "", text: PLAYBOOK_UNREAD }] };
  const taken = new Map(stored.map((t) => [triggerSlot(t), t]));
  const onTheStock = lineThere(stored);
  const ops: TriggerOp[] = [];
  const notWritten: Array<{ op: "kept"; id: string; text: string }> = [];
  for (const { ref, template } of playbookRefs(templates)) {
    if (template.writtenOn === "WATCH" || isTheFloorTemplate(template)) continue;
    const priced = pricedTemplate(template, at);
    if ("missing" in priced) {
      notWritten.push({ op: "kept", id: "", text: notWrittenLine(templateWords(template), missingWords(priced.missing, at)) });
      continue;
    }
    const trigger: Trigger = { ...priced.trigger, id: mintId(), source: "DEFAULT" } as Trigger;
    const there = taken.get(triggerSlot(trigger)) ?? onTheStock(trigger);
    if (there) {
      notWritten.push({ op: "kept", id: there.id, text: `Kept ${sentenceOf(there)}; the playbook's ${sentenceOf(trigger)} not written` });
      continue;
    }
    taken.set(triggerSlot(trigger), trigger);
    ops.push({ op: "add", trigger });
  }
  return { ops, notWritten };
}

/** How long after midnight Eastern a day's bar is finished and on the chart: 4:20 PM (getDailyBars). */
const BAR_FINISHED_MS = (16 * 60 + 20) * 60_000;

/**
 * The stock's own lines as the chart is read with them (`PriceStructureInput.lines`, the chart's `linesGap`): every
 * typed price they name, and the last finished day on the chart when the thesis was last written. A holding's is the
 * writing its buy was made on: one refreshed since the buy reads the day it was first written. Null for no stock.
 */
export function linesOf(
  stock: { triggers: readonly Pick<Trigger, "predicate">[]; createdAt: Date | null; researchUpdatedAt: Date | null; boughtAt: Date | null } | null | undefined,
): PriceStructureInput["lines"] {
  if (!stock) return null;
  const { createdAt, researchUpdatedAt, boughtAt } = stock;
  const written = researchUpdatedAt && !(boughtAt && researchUpdatedAt > boughtAt) ? researchUpdatedAt : createdAt;
  return { prices: typedPricesOf(stock.triggers), writtenOn: written ? etDay(new Date(written.getTime() - BAR_FINISHED_MS)) : null };
}

/** What a key reads its number from: the chart, the buy (null on a stock we only watch), its sale price, and on a holding bought out of a flag, that flag's high (`boughtFlagHigh`). */
export interface FillPrices {
  chart: PriceStructure | null;
  buy: number | null;
  sale: number | null;
  flagHigh?: number | null;
}

/**
 * The number a key stands for, read as PLACEHOLDERS says. Undefined where
 * there is none: no base, no gap, no prior high above the buy, no buy, no chart.
 */
export function fillValue(name: Placeholder, at: FillPrices): number | undefined {
  const c = at.chart;
  const buy = at.buy;
  const above = c?.swings.lastHigh && buy != null && c.swings.lastHigh.price > buy ? c.swings.lastHigh.price : null;
  // A gap up: the playbooks that read a gap buy one that held. KEYS's PEAD buy was priced off a gap down (Nov 16, 2026).
  // On a stock with lines, the gap they were priced from (`linesGap`): a holding's lines come from the gap its buy was made on.
  const gapUp = c?.linesGap ?? c?.gaps.find((g) => g.direction === "UP");
  // Once a flag has broken out, the newest 20-day high is the breakout's own, above what we paid: a holding bought out of a flag keeps that flag's.
  const flagHigh = at.flagHigh ?? c?.range.high20;
  const values: Record<string, number | null | undefined> = {
    "{pivot}": c?.base?.pivot,
    "{pivotChase}": c?.base ? c.base.pivot * (1 + CHASE_LIMIT_PCT / 100) : null,
    "{pivotExpected}": c?.base ? c.base.pivot * (1 + BREAKOUT_EXPECTED_PCT / 100) : null,
    "{flagHigh}": flagHigh,
    "{flagHighChase}": flagHigh != null ? flagHigh * (1 + CHASE_LIMIT_PCT / 100) : null,
    "{gapDayHigh}": gapUp?.high,
    "{gapDayHighChase}": gapUp ? gapUp.high * (1 + CHASE_LIMIT_PCT / 100) : null,
    "{gapDayMid}": gapUp?.mid,
    "{gapDayLow}": gapUp?.low,
    "{reportDayMid}": c?.reportDay?.mid,
    "{reportDayLow}": c?.reportDay?.low,
    "{swingLow}": c?.swings.lastLow?.price,
    "{flushLow}": c?.flush?.low.price,
    "{higherLow}": c?.flush?.higherLow?.price,
    "{high20}": c?.range.high20,
    "{baseLow}": c?.base?.low,
    "{priorHigh}": above,
    // With no chart, whether a prior high is above the buy is unknown: no number.
    "{priorHighOrTwiceRisk}": !c || buy == null ? null : above ?? (at.sale != null && at.sale < buy ? buy + 2 * (buy - at.sale) : null),
    "{twiceRisk}": buy != null && at.sale != null && at.sale < buy ? buy + 2 * (buy - at.sale) : null,
    "{low52}": c?.range.low52w,
    "{flagLow}": c?.range.low20,
    "{price}": c?.price,
    "{sellPrice}": at.sale,
  };
  const v = values[name];
  return v != null && Number.isFinite(v) ? Math.round(v * 100) / 100 : undefined;
}

/** Why a key has no number today, in a few words. */
export function noNumberWhy(name: Placeholder, at: FillPrices): string {
  if (["{sellPrice}", "{priorHigh}", "{priorHighOrTwiceRisk}", "{twiceRisk}"].includes(name) && at.buy == null) return "it is measured from our buy, and we don't own the stock";
  if (name === "{twiceRisk}") return "the stock has no sell price under the buy";
  if (!at.chart && name !== "{sellPrice}") return "the chart couldn't be read";
  if (["{pivot}", "{pivotChase}", "{pivotExpected}", "{baseLow}"].includes(name)) return "the chart has no base";
  if (name.startsWith("{gapDay")) return "the chart has no gap up of 3% or more in the last 10 sessions";
  if (name.startsWith("{reportDay")) return "the chart has no report day in the last 10 sessions: no report, its session hasn't closed yet, or the calendar couldn't be read";
  if (name === "{swingLow}") return "the chart has no confirmed swing low";
  if (name === "{higherLow}") return "the chart has no higher low since its 60-day low: no swing low has formed above it, or the price has gone under the last one";
  if (name === "{priorHigh}" || name === "{priorHighOrTwiceRisk}") return "the chart has no swing high above our buy";
  if (name === "{sellPrice}") return "the stock has no sell price";
  return "the chart has no number for it today";
}

/**
 * A template priced from `at`, marked with the list it is on; or the keys with no number today. The floor is not
 * marked: it is the stock's floor whoever wrote it, and stays one if it is set to wait for the close (a marked sale on
 * the close is the playbook's failure line, `isCloseSaleLine`).
 */
export function pricedTemplate(t: Template, at: FillPrices): { trigger: Omit<Trigger, "id"> } | { missing: Placeholder[] } {
  const { writtenOn, predicate, floor: _floor, ...rest } = t;
  const missing = (templatePlaceholders(predicate) as Placeholder[]).filter((m) => fillValue(m, at) == null);
  if (missing.length) return { missing };
  return { trigger: { ...rest, predicate: fillTemplate(predicate, (m) => fillValue(m, at)!) as Trigger["predicate"], ...(isTheFloorTemplate(t) ? {} : { playbook: writtenOn }) } };
}

/** Why the keys have no number today, in words, each reason once ("the chart has no base"). */
export function missingWords(missing: Placeholder[], at: FillPrices): string {
  return [...new Set(missing.map((m) => noNumberWhy(m, at)))].join("; ");
}

/** Each key with no number today and why, in one clause ("{gapDayHigh}: the chart has no gap up…"). */
export function missingKeys(missing: Placeholder[], at: FillPrices): string {
  return missing.map((m) => `${m}: ${noNumberWhy(m, at)}`).join("; ");
}

/** Why a line that reads the event date is not written on a stock with none. */
export const NO_EVENT_DATE = "it reads the event date, and the stock has none: once the date is set, put it on from the playbook";

/**
 * A playbook's watch triggers, priced from the chart, each a stored trigger
 * (`pricedTemplate`) marked `playbook: "WATCH"`: what every caller saves, the
 * Writer's save tool and edit_triggers' move alike. One whose key the chart
 * doesn't have today is not written, and one that reads the event date on a
 * stock with none (`eventDate`, the date the save leaves on it) is not either;
 * `notWritten` says which and why.
 */
export function playbookWatchTriggers(templates: Template[], chart: PriceStructure | null, eventDate: Date | string | null | undefined): { triggers: Array<Record<string, unknown>>; notWritten: Array<{ ref: string; sentence: string; why: string; action: string }> } {
  const at: FillPrices = { chart, buy: null, sale: null };
  const triggers: Array<Record<string, unknown>> = [];
  const notWritten: Array<{ ref: string; sentence: string; why: string; action: string }> = [];
  for (const { ref, template } of playbookRefs(templates)) {
    if (template.writtenOn !== "WATCH") continue;
    if (eventDate == null && triggersReadEventDate(null, [template])) {
      notWritten.push({ ref, sentence: templateWords(template), why: NO_EVENT_DATE, action: template.action });
      continue;
    }
    const priced = pricedTemplate(template, at);
    if ("missing" in priced) notWritten.push({ ref, sentence: templateWords(template), why: missingWords(priced.missing, at), action: template.action });
    else triggers.push(priced.trigger);
  }
  return { triggers, notWritten };
}

/**
 * A watch's lines when its playbook is chosen or changed, one rule whatever moves it (the Writer's save, and the
 * playbook choice on a watch in edit_triggers, expert review 1.16-5): every line a playbook put on the watch (marked
 * `playbook: "WATCH"`) comes off, except one `keep` names; the new playbook's watch lines go on, priced from today's
 * chart (`playbookWatchTriggers`, which leaves off a line that reads an event date the stock lacks), except one whose kind the stock already holds, which stays (`besides`). The same
 * for any two playbooks.
 * `notWritten` is each line code couldn't price, with why. Pure.
 */
export function watchMoveWrites(
  templates: Template[],
  stored: Trigger[],
  chart: PriceStructure | null,
  eventDate: Date | string | null | undefined,
  keep: ReadonlySet<string> = new Set(),
): {
  add: Array<Record<string, unknown>>;
  remove: string[];
  notWritten: Array<{ ref: string; sentence: string; why: string; action: string }>;
  besides: Array<{ trigger: Record<string, unknown>; there: Trigger }>;
} {
  const { triggers, notWritten } = playbookWatchTriggers(templates, chart, eventDate);
  const remove = stored.filter((t) => t.playbook === "WATCH" && !keep.has(t.id)).map((t) => t.id);
  const taken = new Map(stored.filter((t) => !remove.includes(t.id)).map((t) => [triggerSlot(t), t]));
  const add: Array<Record<string, unknown>> = [];
  const besides: Array<{ trigger: Record<string, unknown>; there: Trigger }> = [];
  for (const t of triggers) {
    const asStored = triggerInputSchema.safeParse(t);
    const there = asStored.success ? taken.get(triggerSlot(asStored.data as Trigger)) : undefined;
    if (there) besides.push({ trigger: t, there });
    else add.push(t);
  }
  return { add, remove, notWritten, besides };
}

/** A buy trigger's average, by its variable, on the chart. */
const AVERAGES: Record<string, "d20" | "d50" | "d150" | "d200"> = { sma20: "d20", sma50: "d50", sma150: "d150", sma200: "d200" };

/** The average a playbook's buy trigger names (its variable, alone or inside an "and"); null when it names none, undefined when the playbook is unread. */
export function buyAverageOf(templates: Template[] | null): string | null | undefined {
  if (!templates) return undefined;
  const named = (p: unknown): string[] => {
    const c = (p ?? {}) as { match?: string; conditions?: unknown[]; variable?: unknown };
    if (c.match === "all" && Array.isArray(c.conditions)) return c.conditions.flatMap(named);
    return typeof c.variable === "string" && AVERAGES[c.variable] ? [c.variable] : [];
  };
  return templates.filter((t) => t.action === "ENTER").flatMap((t) => named(t.predicate))[0] ?? null;
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * How a buy's stop sits against a normal day's move, in numbers, when it is
 * closer to the buy than the playbook's closest distance (its floor trigger's `closestAtr`, in ATR):
 * an ordinary day can reach it. A fact the agent reads, never a refusal
 * (g-audit-too-volatile, Dec 4): whether to buy anyway, buy half, wait for the
 * range to narrow or pass is its call, from its instructions. Null when the
 * stop is far enough, or the ATR is unknown. Pure.
 */
export function normalDayLine(p: { setup: Setup; entry: number; stop: number; atr: number | null }): string | null {
  const minAtr = closestAtrOf(p.setup);
  if (p.atr == null || !(p.atr > 0) || !(p.entry > 0)) return null;
  const dist = Math.abs(p.entry - p.stop);
  if (dist >= minAtr * p.atr) return null;
  const pct = (n: number) => `${((n / p.entry) * 100).toFixed(1)}%`;
  return `A normal day can reach this stop: ${usd(p.stop)} is ${pct(dist)} (${normalDays(dist, p.atr, 2)} ATR) from the ${usd(p.entry)} buy, the stock moves ${usd(p.atr)} on a normal day (1 ATR, ${pct(p.atr)}), and ${p.setup.words.name} puts its stop at least ${minAtr} ATR (${usd(minAtr * p.atr)}, ${pct(minAtr * p.atr)}) under the buy.`;
}

/**
 * The one rule a buy's stop must keep: never further under the buy than the
 * analyst's widest stop (its "Stop when buying" %, the owner's setting, expert
 * review 1.12-1). Null when it keeps it. To the hundredth of a percent, so a
 * stop at exactly the widest ($377.20 under a $410 buy, 8%) keeps it. Pure.
 */
export function widestStopProblem(p: { entry: number; stop: number; widestPct: number }): string | null {
  const dist = Math.abs(p.entry - p.stop);
  const lowest = autoStopPrice(p.entry, p.widestPct);
  // The lowest price is rounded to the cent, so it can sit a hair past the %: the price this names must pass.
  if (Math.round((dist / p.entry) * 10_000) / 100 <= p.widestPct || dist <= p.entry - lowest) return null;
  return `the sale ${usd(p.stop)} is ${((dist / p.entry) * 100).toFixed(1)}% from the buy at ${usd(p.entry)} (the live price at this call), and this analyst's widest stop is ${p.widestPct}% (the owner's setting): no lower than ${usd(lowest)}. Where the chart's line is deeper than that, the stop sits at the widest inside it, or the buy waits for a closer price, or passes; the stop doesn't go wider`;
}

/**
 * The stop a buy gets when it names none (expert review 1.12-1): its
 * playbook's chart line (its floor trigger's `floor`, ./setups.ts floorOf) on today's chart, at
 * least the playbook's closest distance (ATR) under the buy, and never wider
 * than the analyst's widest stop (`widestPct`). No line, or one that can't be
 * read: the stop sits at the widest. A line deeper than the widest: the stop
 * sits at the widest, and `note` says how far inside the line that is, so the
 * agent can wait for a closer buy or pass. A stock whose normal day is wider
 * than the widest stop allows: the stop sits at the widest, and `note` says in
 * numbers that an ordinary day can reach it (normalDayLine); the agent
 * decides (g-audit-too-volatile). Pure.
 */
export function playbookFloor(p: { setup: Setup; entry: number; chart: PriceStructure | null; atr: number | null; buyAverage?: string | null; widestPct: number }): { price: number; note: string } | { refused: string } {
  const atr = p.atr ?? p.chart?.atr14?.dollars ?? null;
  const widest = autoStopPrice(p.entry, p.widestPct);
  const atWidest = (why: string) => ({ price: widest, note: `The stop is this analyst's widest, ${p.widestPct}% under the buy at $${widest.toFixed(2)}: ${why}.` });
  // The playbook's closest distance is past the widest: no chart line can be used, and the widest is inside a normal day.
  const tooClose = normalDayLine({ setup: p.setup, entry: p.entry, stop: widest, atr });
  if (tooClose) return { price: widest, note: `The stop is this analyst's widest, ${p.widestPct}% under the buy at $${widest.toFixed(2)}, the furthest your setting allows. ${tooClose}` };
  const f = floorOf(p.setup)?.line;
  const minAtr = closestAtrOf(p.setup);
  if (!f) return atWidest("the playbook names no chart line for it");
  // The line's distance from the buy is checked in ATR: with no ATR, the widest.
  if (atr == null) return atWidest("the ATR couldn't be read, so the playbook's line can't be checked against a normal day's range");
  const at: FillPrices = { chart: p.chart, buy: p.entry, sale: null };
  let level: number;
  let name: string;
  if ("key" in f) {
    const keyed = fillValue(f.key, at);
    if (keyed == null) return atWidest(`the playbook's line is ${f.key} (${PLACEHOLDER_NAMES[f.key] ?? f.key}), and ${noNumberWhy(f.key, at)}`);
    level = keyed;
    name = `${f.key} (${PLACEHOLDER_NAMES[f.key] ?? f.key})`;
  } else {
    // The average bought is the one the playbook's own buy trigger names (buyAverageOf), read off the chart.
    const avg = p.buyAverage && AVERAGES[p.buyAverage] ? p.chart?.sma[AVERAGES[p.buyAverage]]?.value ?? null : null;
    if (avg == null) return atWidest("the playbook's line, one ATR under the average bought, couldn't be read");
    level = Math.min(avg, p.entry) - atr;
    name = `one ATR under the ${p.buyAverage!.slice(3)}-day average`;
  }
  if (level >= p.entry) return { refused: `The playbook's line ${name} is $${level.toFixed(2)}, not under the $${p.entry.toFixed(2)} buy.` };
  // At least the playbook's closest distance under the buy: a line inside a normal day's range moves down to it.
  const closest = p.entry - minAtr * atr;
  let price = Math.round(Math.min(level, closest) * 100) / 100;
  // A cent lower when rounding left it inside the closest distance.
  if (p.entry - price < minAtr * atr) price = Math.round(price * 100 - 1) / 100;
  if (price < widest) {
    const pct = ((p.entry - level) / p.entry) * 100;
    return atWidest(`the playbook's line ${name} is $${level.toFixed(2)}, ${pct.toFixed(1)}% under the buy, so the stop sits $${(widest - level).toFixed(2)} above that line, where a normal swing can reach it. A closer buy keeps the stop on the line`);
  }
  const pct = ((p.entry - price) / p.entry) * 100;
  if (price < level) return { price, note: `The stop is $${price.toFixed(2)}, ${pct.toFixed(1)}% under the buy: the playbook's line ${name} at $${level.toFixed(2)} is within ${minAtr} ATR of the buy, so the stop sits ${minAtr} ATR under the buy, inside this analyst's ${p.widestPct}% widest stop.` };
  return { price, note: `The stop is the playbook's line ${name}, $${price.toFixed(2)}, ${pct.toFixed(1)}% under the buy, inside this analyst's ${p.widestPct}% widest stop.` };
}

/** A playbook watch trigger the stock doesn't carry, as the Writer reads it after a refresh on the same playbook. */
export interface MissingPlaybookTrigger {
  ref: string;
  sentence: string;
  rationale: string;
  /** When it could first fire if put back ("can first fire Nov 26, 2026"), when its condition has a date. */
  fires?: string | null;
}

/**
 * The stock's playbook's watch triggers it doesn't carry now (by slot, as the
 * save matches them), each by its reference and, with a date in it, when it
 * could first fire. BBIO, Nov 25: its event moved to Feb 4 and the window buys
 * taken off before stayed off, and the refresh never saw them. The Writer
 * reads it after a refresh, and set_catalyst_date's answer names it (4.3-6).
 */
export function missingPlaybookTriggers(templates: Template[] | null, on: Trigger[], when: { now: Date; event: Date | null }): MissingPlaybookTrigger[] {
  if (!templates) return [];
  const taken = new Set(on.map((t) => triggerSlot(t)));
  return playbookRefs(templates)
    .filter((r) => r.template.writtenOn === "WATCH" && !taken.has(triggerSlot(r.template as unknown as Trigger)))
    .map(({ ref, template }) => {
      const fires = firstFireDate(template.predicate, when);
      return { ref, sentence: templateSentence(template), rationale: template.rationale ?? "", fires: fires ? fireDateLabel(fires) : null };
    });
}

/** What a read of playbooks hands back: its text, and a row each for the page. */
export type PlaybooksReply = { summary: string; data: { items: ToolUIItem[] }; sources: [] };

/** Playbooks as the page lists them: a row each, its name and what it is for. */
export function playbooksTable(playbooks: readonly Setup[]): ToolUIItem {
  return { kind: "table", columns: ["Playbook", "What it is"], rows: playbooks.map((s) => ({ cells: [s.words.name, s.words.about] })) };
}

/** A section of the reply: its heading, then the playbooks in full or a line. */
export interface Section {
  heading: string;
  playbooks: Setup[];
  line?: string;
}

/**
 * The reply's text and rows: each section under its heading, each playbook in its one text, the playbooks a blank
 * line apart. On the page, a section's playbooks are a table, a row each with its name and what it is for. Pure.
 */
export function playbooksReply(sections: Section[], templates: ((setupId: string) => Template[]) | null): PlaybooksReply {
  const text = (s: Setup) => playbookText(s, templates ? templates(s.id) : null);
  const summary = sections.map((sec) => `## ${sec.heading}\n${[...(sec.line ? [sec.line] : []), ...sec.playbooks.map(text)].join("\n\n")}`).join("\n\n");
  const items: ToolUIItem[] = sections.flatMap((sec) => [
    ...(sec.line ? [{ kind: "generic" as const, text: sec.line }] : []),
    ...(sec.playbooks.length ? [playbooksTable(sec.playbooks)] : []),
  ]);
  return { summary, data: { items }, sources: [] };
}

/** An analyst's name in a heading: "Tech Leaders' playbooks", "Quality Bench's playbooks". */
const whose = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

/**
 * The sections of a read by analyst or by stock: the analyst's playbooks, then the stock's own, named when it is among
 * them. A playbook already printed is named, not printed twice. Pure.
 */
export function playbookSections(analyst: { name: string; setups: Setup[] } | null, stock: { ticker: string; own: Setup | undefined } | null): Section[] {
  const sections: Section[] = [];
  const shown = new Set<string>();
  const add = (sec: Section) => {
    const again = sec.playbooks.filter((s) => shown.has(s.id));
    const line = sec.line ?? (again.length ? `${again.map(playbookTitle).join(", ")}, above.` : undefined);
    sections.push({ ...sec, line, playbooks: sec.playbooks.filter((s) => !shown.has(s.id)) });
    for (const s of sec.playbooks) shown.add(s.id);
  };
  if (analyst) add({ heading: `${whose(analyst.name)} playbooks`, playbooks: analyst.setups });
  if (stock) {
    const heading = `$${stock.ticker}'s playbook`;
    if (!stock.own) add({ heading, playbooks: [], line: NO_PLAYBOOK });
    else if (analyst && shown.has(stock.own.id)) add({ heading, playbooks: [], line: `${playbookTitle(stock.own)}, among ${whose(analyst.name)} above.` });
    else add({ heading, playbooks: [stock.own] });
  }
  return sections;
}

/** What a call of get_playbooks says of an analyst's playbooks and a stock's, from the playbooks in hand: for a replay or a test, which have them and not the run. */
export function playbooksText(
  analyst: { name: string; setups: Setup[] } | null,
  stock: { ticker: string; own: Setup | undefined } | null,
  templates: ((setupId: string) => Template[]) | null,
): string {
  return playbooksReply(playbookSections(analyst, stock), templates).summary;
}

/** What a call of get_playbooks says of playbooks read by name, from the playbooks in hand. */
export function namedPlaybooksText(named: Setup[], templates: ((setupId: string) => Template[]) | null): string {
  return playbooksReply([{ heading: playbooksHeading(named), playbooks: named }], templates).summary;
}

export const playbooksHeading = (named: Setup[]) => (named.length === 1 ? "The playbook" : "The playbooks");

