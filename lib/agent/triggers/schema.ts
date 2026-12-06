/**
 * Zod schemas for triggers: the save gate every writer goes through (the
 * agents' tools, the trigger popover, the level rules) and the condition the
 * agents write. A condition is in the shape (./condition) and is valid when
 * its measure says so (`refusalOf`, from the catalog). A new measure is one
 * catalog entry; this file lists the measures from the catalog and needs no
 * change.
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { Condition, Direction, SettingDef, VariableId, Watch, When } from "./condition/types";
import { directionWords, type MeasureDef } from "./condition/measure";
import { MEASURES, STOCK_MEASURES, declaredOnly, settingDefs } from "./condition/catalog";
import { notACondition, refusalOf } from "./condition/valid";
import { settingRefusal } from "./condition/range";
import { FIRE_MODES, isFireMode } from "./fire-mode";

/**
 * A trigger's condition, in the condition shape (./condition): one its
 * measures can check, every number in range (from the catalog). Anything else
 * is refused with the measure's sentence naming the number; a removed
 * condition is never parsed as a live one.
 */
export const triggerPredicateSchema = z.unknown().transform((p, ctx): When => {
  const refused = refusalOf(p);
  if (refused) {
    ctx.addIssue({ code: "custom", message: refused });
    return z.NEVER;
  }
  return declaredOnly(p as When);
});

/**
 * The condition as the model writes it: one branch per measure, keyed on
 * `watch`, holding only the fields that measure takes (its buttons, its
 * value, what it is measured from, its own settings), so a model has nothing
 * to fill that the measure doesn't read. It is the form's fields: a price's
 * one input takes a dollar number or a line (the 50-day average), and a
 * filing's is which filing. A number's range is not written here: the save
 * holds each value and setting to the catalog's range (./condition/range) and
 * a refusal names the number. A field a branch doesn't list is dropped. The condition
 * is defined once per tool (`Condition`); `toStored` maps it onto the stored
 * shape. An old kind is refused with the list of measures.
 */
export function predicateInputSchema(opts: { keys?: boolean; noTypedPrices?: boolean } = {}) {
  if (opts.noTypedPrices) return (keyedPricePredicate ??= buildPredicateInputSchema(true, true));
  return opts.keys ? (keyedPredicate ??= buildPredicateInputSchema(true)) : (agentPredicate ??= buildPredicateInputSchema(false));
}
let agentPredicate: ReturnType<typeof buildPredicateInputSchema> | undefined;
let keyedPredicate: ReturnType<typeof buildPredicateInputSchema> | undefined;
/** The Writer's: a price is a chart key or a line, never a typed number. */
let keyedPricePredicate: ReturnType<typeof buildPredicateInputSchema> | undefined;

/** A chart key in place of a number ({pivot}, {gapDayHigh}): edit_triggers writes today's number before the save. */
export const CHART_KEY = /^\{[A-Za-z0-9]+\}$/;
export const isChartKey = (v: unknown): v is string => typeof v === "string" && CHART_KEY.test(v);
/** The measures whose number a key can stand for: a price, and a move measured from a line. */
const KEYED: ReadonlySet<string> = new Set(["price", "move"]);

/** The condition with each key read as 1, so its shape is checked before code prices it. */
function keysAsOne(w: unknown): unknown {
  if (!w || typeof w !== "object") return w;
  const c = w as { match?: string; conditions?: unknown[]; value?: unknown };
  if (c.match === "all" && Array.isArray(c.conditions)) return { ...c, conditions: c.conditions.map(keysAsOne) };
  return isChartKey(c.value) ? { ...c, value: 1 } : c;
}

function buildPredicateInputSchema(keys: boolean, noTypedPrices = false) {
  const byWatch = Object.fromEntries(STOCK_MEASURES.map((m) => [m.id, measureBranch(m, keys, noTypedPrices)])) as Record<Watch, z.ZodObject>;
  // A refusal says what's wrong: the field a measure is missing, or, for no measure at all, the list of them.
  const explain = (input: unknown): string => {
    const w = input && typeof input === "object" ? (input as { watch?: unknown }).watch : undefined;
    const branch = typeof w === "string" ? byWatch[w as Watch] : undefined;
    const issue = branch?.safeParse(input).error?.issues[0];
    if (!issue) return notACondition(input);
    // A setting out of range or none of its choices: the catalog's own sentence, the one the save and the form say.
    if (issue.path[0] === "settings" && issue.path.length > 1) {
      const key = String(issue.path[1]);
      let defs: readonly SettingDef[] = [];
      try {
        defs = settingDefs(input as Condition);
      } catch {
        defs = [];
      }
      const def = defs.find((d) => d.key === key);
      const said = def ? settingRefusal(def, (input as { settings?: Record<string, unknown> }).settings?.[key]) : null;
      if (said) return said;
    }
    // The choice written as storage keeps it (`variable`) where the measure reads it from `value`. (The Writer's
    // refusals of 11-10 and 11-13 were not a model writing this: its own parse had already converted the call.)
    const sent = input as { value?: unknown; variable?: unknown };
    if (issue.path[0] === "value" && sent.value == null && typeof sent.variable === "string" && choiceInValue(MEASURES[w as Watch])) {
      return `For ${w}, ${JSON.stringify(sent.variable)} goes in \`value\`, not \`variable\`. ${MEASURES[w as Watch].shape}`;
    }
    const field = issue.path.join(".") || "condition";
    return `For ${w}, \`${field}\` is wrong: ${issue.message}. ${MEASURES[w as Watch].shape}`;
  };
  const branches = Object.values(byWatch) as unknown as [z.ZodObject, z.ZodObject, ...z.ZodObject[]];
  // `anyOf`, not `oneOf`: with the same branches as a discriminated union (`oneOf`), DOCU's trigger
  // run stopped writing triggers at all (0 of 8 re-priced, 3 bought into the dip); as `anyOf`, 8 of 8.
  const condition = z.union(branches, { error: (iss) => explain(iss.input) }).meta({ id: "Condition" });
  const stored = condition.transform((c) => toStored(c as AgentCondition));
  // Two or more conditions that must all hold. "Either one" is two triggers.
  const group = z.object({
    match: z.literal("all"),
    conditions: z.array(stored).min(2).max(8),
  });
  return z
    .union([stored, group], { error: (iss) => explain(iss.input) })
    .describe("One condition, or { match: \"all\", conditions } for two or more that must all hold. For either one, write two triggers.")
    .superRefine((w, ctx) => {
      const refused = refusalOf(keys ? keysAsOne(w) : w);
      if (refused) ctx.addIssue({ code: "custom", message: refused });
    })
    // A setting the measure doesn't take is dropped, never stored.
    .transform((w) => declaredOnly(w as When));
}

/** The variables a measure can read with one of its buttons: the ones the form's {x} menu offers. */
function fittingVariables(m: MeasureDef) {
  return (m.variables?.options ?? []).filter((o) =>
    (m.buttons ?? [{ is: undefined }]).some((b) => m.fits({ watch: m.id, is: b.is, variable: o.id, value: 1 } as Condition)),
  );
}

/**
 * One measure's condition: its own fields only. A number's range is not
 * said here: the save holds it to the catalog's range and refuses with the
 * sentence naming the number (./condition/range).
 */
function measureBranch(m: MeasureDef, keys = false, noTypedPrices = false) {
  // The branch's fields say what the measure takes; its sentence (`m.shape`) is for a refusal, not repeated here.
  // A measure with no buttons says what it watches, and what its number is, on `watch` (the catalog's `watches`).
  const shape: Record<string, z.ZodTypeAny> = { watch: m.watches ? z.literal(m.id).describe(m.watches) : z.literal(m.id) };
  // What each direction fires on, in the catalog's words (PANW 11-19: "below" written for a break above its old high).
  if (m.buttons) shape.is = z.enum(m.buttons.map((b) => b.is) as [Direction, ...Direction[]]).describe(directionWords(m)!);
  const fitting = fittingVariables(m);
  const ids = fitting.map((o) => o.id) as [VariableId, ...VariableId[]];
  // A key, where this caller takes one: code writes today's number (edit_triggers).
  const key = keys && KEYED.has(m.id) ? [z.string().regex(CHART_KEY)] : [];
  if (m.value.none) {
    // Its choice (a filing's kind) is its value; one with no choice takes nothing more (the Market Reviewer's high note, expert review F1-1).
    if (ids.length) shape.value = z.enum(ids);
  } else if (m.variables?.mode === "replace") {
    // A price on an agent run is a line or a key (the chat types the owner's); any other number stays a number.
    shape.value = noTypedPrices && m.id === "price" ? z.union([z.enum(ids), ...key]) : z.union([z.number(), z.enum(ids), ...key]);
  } else {
    const n = key.length ? z.union([z.number(), ...key]) : z.number();
    // A button with no number (a named day) leaves it out: the measure's own check says which take one.
    shape.value = m.value.zero != null || m.value.noneFor?.length ? n.optional() : n;
  }
  if (m.variables?.mode === "from") shape.variable = m.value.noneFor?.length ? z.enum(ids).optional() : z.enum(ids);
  const settings = m.settings ?? [];
  if (settings.length) {
    const fields: Record<string, z.ZodTypeAny> = {};
    for (const d of settings) {
      const sample = d.options?.[0]?.value ?? d.default;
      // A setting with choices is its enum; a yes/no says what yes means.
      const typed = d.date
        ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(`${d.label ?? "A day"}.`)
        : d.options
        ? typeof sample === "boolean"
          ? z.boolean().describe(`true: ${d.options.find((o) => o.value === true)?.label.toLowerCase()}.`)
          : z.literal(d.options.map((o) => o.value) as [string | number, ...(string | number)[]])
        : d.label
          ? z.number().describe(`${d.label}.`)
          : z.number();
      fields[d.key] = typed.optional();
    }
    shape.settings = z.object(fields).optional();
  }
  return z.object(shape);
}

/** A measure whose choice (a filing, a line) the model writes in `value` and storage keeps in `variable`. */
function choiceInValue(m: MeasureDef | undefined): boolean {
  return !!m && (m.value.none === true || m.variables?.mode === "replace");
}

type AgentCondition = { watch: Watch; is?: Condition["is"]; value?: number | VariableId | string; variable?: VariableId; settings?: Record<string, unknown> };

/** The agents' condition, stored: a line or a filing in `value` is the stored `variable`; no empty settings. */
function toStored({ value, variable, settings, ...base }: AgentCondition): Condition {
  const rest = settings && Object.keys(settings).length ? { ...base, settings } : base;
  const mode = MEASURES[rest.watch]?.variables?.mode;
  if (mode === "replace") return { ...rest, ...(isChartKey(value) ? { value } : typeof value === "string" ? { variable: value } : value != null ? { value } : {}) } as Condition;
  return { ...rest, ...(value != null ? { value } : {}), ...(mode === "from" && variable != null ? { variable } : {}) } as Condition;
}

/** The actions a stock's trigger can take: what an agent's tool is shown. */
/** What each On fire choice does, for whoever writes one: the add's field and the edit's say the same. */
const FIRE_MODE_WORDS =
  "Who acts when it fires. Leave it out for the usual: a review waits for the next morning review (NEXT_MORNING, Flag for Review), anything else goes to an agent right away (ASK_NOW, Send to Agent). ASK_NOW on a review that can't wait: a sharp drop, a broken level, a milestone. DO_IT (Auto-sell): the sale goes in at this line with no agent deciding. Only the owner makes a buy, add or trim automatic.";

export const triggerActionSchema = z.enum(["REVIEW", "EXIT", "ENTER", "ADD", "TRIM", "STOP_WATCHING"]);

/**
 * What each action does when its trigger fires, for whoever writes one (expert review 4.1): the action is the
 * order, and the note only explains it. MU's add line carried "do not add before the report… I want a look" and
 * fired as an add on Dec 1.
 */
export const TRIGGER_ACTION_WORDS =
  "On a watch: ENTER (Buy if) proposes a buy; STOP_WATCHING ends the watch, never selling. On a holding: ADD (Add if) buys more, TRIM (Trim if) sells part, EXIT (Sell if) sells it all. REVIEW asks for a look, no trade: a line meant to bring a look before any trade is a REVIEW.";
/** Every stored action: a stock's, and the account's own on a market trigger (./market). */
const storedActionSchema = z.enum([...triggerActionSchema.options, "RUN_PORTFOLIO_MANAGER"]);

export const triggerSchema = z.object({
  // Stable id, REQUIRED at evaluation time — the trigger-evaluator drops
  // any trigger without one (parseTriggers), and the lastFiredAt
  // stamping keys off it. The LLM never supplies an id (it's an internal
  // field), so we GENERATE one here via .default() when omitted. Before
  // 2026-06-02 this was a bare .optional() whose "auto-generated if
  // omitted" description was never implemented — agent-supplied trigger
  // arrays persisted id-less, and the evaluator silently skipped them, so
  // ENTER/EXIT triggers on 25 of 30 theses (incl. live MRVL/TSM stops)
  // never fired. See docs + the trigger-id backfill.
  id: z
    .string()
    .default(() => randomUUID())
    .describe("Stable id; auto-generated when the writer omits it."),
  predicate: triggerPredicateSchema,
  action: storedActionSchema,
  rationale: z
    .string()
    .min(1)
    .describe(
      "What this trigger protects or waits for, in one sentence: the note the owner reads. Its action and its fire mode say what happens when it fires, never this note.",
    ),
  lastFiredAt: z.string().datetime().optional(),
  falseAtCloseAt: z.string().datetime().optional().describe("Evaluator-stamped: when a close last found it false after it fired. Do not set."),
  firedFilings: z
    .array(z.string())
    .max(50)
    .optional()
    .describe("Evaluator-stamped on a filing trigger: the filings it has fired on. Do not set."),
  firedReports: z
    .array(z.string())
    .max(8)
    .optional()
    .describe("Evaluator-stamped on an earnings heads-up: the report dates it has fired for. Do not set."),
  // No .default(): this is also the read gate, and the write paths stamp the action's default (./fire-mode).
  fireMode: z
    .enum(FIRE_MODES)
    .optional()
    .describe(
      FIRE_MODE_WORDS,
    ),
  trimPct: z.number().min(1).max(99).optional().describe("A trim's size: the % of the position it sells, in every On fire mode. Omitted: 50."),
  // Server-owned provenance. Deliberately NO .default() — this schema is
  // also the disk-READ gate (trigger-evaluator, get-theses, thesis-sheet-
  // state, tactical-run, live-evaluate), so a default would silently
  // relabel every legacy rung as whatever we picked. Absent stays absent.
  // The write paths stamp it; the model never supplies it (anything it
  // fabricates is overwritten server-side).
  source: z
    .enum(["DEFAULT", "AGENT", "PRINCIPAL"])
    .optional()
    .describe(
      "Server-owned. Who authored this rung's value: DEFAULT (code template), AGENT, or PRINCIPAL (UI). Do not set — it is stamped server-side and any supplied value is overwritten.",
    ),
  playbook: z.enum(["WATCH", "PROPOSAL", "FILL"]).optional(),
});

export const triggersArraySchema = z
  .array(triggerSchema)
  .max(20)
  .describe(
    "Structured triggers attached to this thesis. Each is a (predicate, action, rationale) tuple the router evaluates deterministically. Capped at 20 per thesis to keep the matching loop bounded.",
  );

/**
 * The trigger shape the two thesis tools show the MODEL: `triggerSchema`
 * without the fields only the server writes. `id` is minted on the way in
 * (ops.ts: `trigger.id || mintId()`; record_thesis mints for the triggers
 * it stores directly), and the evaluator and the write paths stamp
 * `lastFiredAt`, `falseAtCloseAt`, `firedFilings`, `firedReports` and `source`. Each of those used to sit in the tool definition saying
 * "do not set" — and `id` carried its `.default(() => randomUUID())`, which
 * the SDK re-ran on every request, so every request's tool definition held
 * a different id. OpenAI caches an exact prefix, so the cache stopped at
 * that id on every step of every run (measured 2026-10-02: the same request
 * cached 71% with the random id and 97% without). The server schema above
 * is unchanged; this is only what the model is shown.
 */
export const triggerInputSchema = triggerSchema
  .omit({
    id: true,
    lastFiredAt: true,
    firedFilings: true,
    firedReports: true,
    falseAtCloseAt: true,
    source: true,
    // A trim's size is the owner's (the dialog); an agent's trim sells the default half unless the run names another.
    trimPct: true,
  })
  .extend({
    predicate: predicateInputSchema(),
    action: triggerActionSchema.describe(TRIGGER_ACTION_WORDS),
    playbook: z.enum(["WATCH"]).optional().describe("WATCH when this trigger is one of the stock's playbook's watch triggers, its prices from the chart. When the stock is bought those come off with the buy; a trigger you write yourself stays. Leave it out on any other trigger."),
  });

export const triggersInputArraySchema = z
  .array(triggerInputSchema)
  .max(20)
  .describe(
    "Structured triggers attached to this thesis. Each is a (predicate, action, rationale) tuple the router evaluates deterministically. Capped at 20 per thesis to keep the matching loop bounded.",
  );

/**
 * One edit to an existing trigger, by id. The ONE shape for every caller that
 * edits a trigger — update_thesis and the thesis writer's submit_thesis both
 * use it. Two hand-written copies drifted on 2026-09-11 (the writer's `action`
 * was a free string, update_thesis's the enum) and a PRAX refresh passed the
 * writer's check, then failed at save with no retry (DAV-257).
 */
/** An edit's new condition (g-edit-condition): the add's shape, replacing the old one whole. */
export const EDIT_CONDITION = "A new condition, replacing the old one whole: to add volume to a buy, send the buy's condition and the volume together.";

export const editTriggerOpSchema = z.looseObject({
  id: z.string().describe("The trigger's id, as shown on the thesis."),
  condition: predicateInputSchema().optional().describe(EDIT_CONDITION),
  value: z.number().optional().describe("The new number, in the trigger's own unit (a price, a %, a count of days)."),
  // Said once, on a trigger that is added: every tool with an edit carries an add beside it.
  action: triggerActionSchema.optional().describe("What it does instead: the choices mean what they do on a trigger you add (`action`)."),
  fire_mode: z.enum(FIRE_MODES).optional().describe("Who acts when it fires, instead: the choices mean what they do on a trigger you add (`fireMode`)."),
  rationale: z.string().optional().describe("Your reason, needed when the number changes: a new number gets a new reason."),
  close: z.boolean().optional().describe("A typed price, an average or a % move: true fires only on the 16:20 close pass; false = intraday."),
});

/**
 * An edit's number. A model that still sends the old `level` / `pct` / `days`
 * has it read as the value, and the old name kept as the unit it promised: an
 * edit naming `level` on a % trigger is refused, as it always was.
 */
export function editNumber(e: { value?: number } & Record<string, unknown>): { value?: number; unit?: "level" | "pct" | "days" } {
  if (e.value !== undefined) return { value: e.value };
  for (const unit of ["level", "pct", "days"] as const) {
    if (typeof e[unit] === "number") return { value: e[unit] as number, unit };
  }
  return {};
}

export type TriggerInput = z.infer<typeof triggerSchema>;

// ── Resilient read-path parse ──────────────────────────────────────────
//
// `triggersArraySchema` is used at BOTH write time and disk-read time,
// and array validation is all-or-nothing: one out-of-range field fails
// the whole array, so every rung on that thesis silently disappears.
//
// This is not theoretical. On 2026-08-16, GD / ASML / ETN each carried a
// review rung with an out-of-range number, and all 8 / 8 / 6 of their rungs,
// entry triggers included, were being discarded on every read. No error, no
// alert. Same silent-failure shape as the id-less bug of 2026-06.
//
// So the read path parses rung-by-rung: anything invalid drops that ONE
// rung, loudly, and the rest of the ladder survives. A field this schema no
// longer has (the wait, `cooldownDays`, deleted 2026-11-17) is dropped by the
// parse, not the rung. The write paths keep using `triggersArraySchema`
// directly and stay strict.

export interface ResilientParseResult {
  triggers: TriggerInput[];
  /** Rungs that could not be read and were dropped. */
  dropped: number;
}

export function parseTriggersResilient(raw: unknown): ResilientParseResult {
  if (!Array.isArray(raw)) {
    // A non-array (or null) is "no triggers", not corruption.
    const whole = triggersArraySchema.safeParse(raw ?? []);
    return {
      triggers: whole.success ? whole.data : [],
      dropped: 0,
    };
  }

  const triggers: TriggerInput[] = [];
  let dropped = 0;

  for (const entry of raw) {
    let candidate = entry;
    // A fire mode this code doesn't know reads as unset (the action's default) rather than losing the rung.
    if (candidate && typeof candidate === "object" && "fireMode" in candidate && !isFireMode((candidate as { fireMode?: unknown }).fireMode)) {
      console.error("[triggers] an unknown fire mode reads as the action's default:", (candidate as { id?: unknown }).id);
      const { fireMode: _unknown, ...rest } = candidate as { fireMode?: unknown };
      void _unknown;
      candidate = rest;
    }

    const parsed = triggerSchema.safeParse(candidate);
    if (parsed.success) {
      triggers.push(parsed.data);
      continue;
    }
    dropped++;
    console.error(
      "[triggers] dropping one unparseable rung; the rest of the ladder is kept:",
      parsed.error.issues.slice(0, 2),
    );
  }

  return { triggers, dropped };
}
