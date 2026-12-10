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
import { DATE_VARIABLES, variableDef } from "./condition/variables";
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
 * The condition as the model writes it: one form for every measure (expert
 * review F2-1), `{ watch, is?, value?, variable?, settings? }`, with one line
 * per measure from the catalog (`takes`) saying what that measure takes and in
 * what unit. Behind the form each measure's own branch checks it, holding only
 * the fields that measure reads: a price's one input takes a dollar number or a
 * line, a filing's is which filing. A direction or a value the measure doesn't
 * take is refused, naming it; a setting or a line it doesn't take is dropped. A number's range
 * is not written here: the save holds each value and setting to the catalog's
 * range (./condition/range) and a refusal names the number. The form is
 * defined once per tool (`Condition`); `toStored` maps it onto the stored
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
    const m = MEASURES[w as Watch];
    // A shape no number saves, by the field it was sent in, before what is missing (F3: a trail sent with settings.at and no variable).
    const why = m.misfit?.(input as Condition);
    if (why) return `${why} ${m.takes ?? m.shape}`;
    const field = issue.path.join(".") || "condition";
    const sent = (input as Record<string, unknown>)[String(issue.path[0])];
    const missing = issue.path.length === 1 && sent == null;
    // A line or a number the measure can't read: what it takes instead, by name (the second read of #1319).
    const own = lineIds(m);
    const linesSaid = own.length ? ` Its lines: ${own.join(", ")}.` : "";
    if (!missing && field === "value" && m.variables?.mode === "replace" && m.id !== "filing") {
      if (typeof sent === "number" && noTypedPrices) return `For ${w}, a run never types a price: write a chart key ({swingLow}, {pivot}, …) or a line in \`value\`, and code writes today's number.${linesSaid}`;
      if (typeof sent === "string") return `For ${w}, "${sent}" is neither a line nor a chart key${keys ? " (a chart key is in braces: {swingLow})" : ""}.${linesSaid}`;
    }
    if (!missing && field === "variable" && typeof sent === "string") return `For ${w}, "${sent}" isn't a line it reads.${linesSaid}`;
    return `For ${w}, \`${field}\` is ${missing ? "missing" : "wrong"}: ${issue.message}. ${m.takes ?? m.shape}`;
  };
  const branches = Object.values(byWatch) as unknown as [z.ZodObject, z.ZodObject, ...z.ZodObject[]];
  // `anyOf`, not `oneOf`, wherever the branches are a union: with them as a discriminated union (`oneOf`), DOCU's
  // trigger run stopped writing triggers at all (0 of 8 re-priced, 3 bought into the dip); as `anyOf`, 8 of 8. The
  // model now sees one form (F2-1), and the branches check it.
  const check = z.union(branches);
  // The form's name and line go on the outermost schema, the one the group and the union name, so each is a plain
  // `$ref` to it: a wrapper around a named schema renders as `allOf`, which OpenAI's strict mode refuses.
  const form = conditionForm(keys, noTypedPrices);
  const stored = form.schema.transform((sent, ctx): Condition => {
    const c = withChoicesNamed(sent);
    const read = check.safeParse(c);
    if (!read.success) {
      ctx.addIssue({ code: "custom", message: explain(c) });
      return z.NEVER;
    }
    const m = MEASURES[c.watch as Watch];
    const takes = new Set(Object.keys(byWatch[c.watch as Watch].shape));
    const stray = (["is", "value"] as const).find((f) => (c as Record<string, unknown>)[f] != null && !takes.has(f));
    if (stray) {
      const why = stray === "is" ? ` (it reads its number or more, so "${c.is}" can't be said)` : "";
      ctx.addIssue({ code: "custom", message: `${c.watch} takes no \`${stray}\`${why}; leave it out. It takes: ${m.takes ?? m.shape}` });
      return z.NEVER;
    }
    return toStored(read.data as AgentCondition);
  }).meta({ id: "Condition", description: form.description });
  // Two or more conditions that must all hold. "Either one" is two triggers.
  const group = z
    .object({
      match: z.literal("all"),
      conditions: z.array(stored).min(2).max(8),
    })
    .meta({ id: "AllOf" });
  return z
    // A single condition's own refusal (the check behind the form) is the one said; else what's wrong, explained.
    .union([stored, group], {
      error: (iss) => {
        const tries = (iss as { errors?: Array<Array<{ code: string; message: string }>> }).errors ?? [];
        const own = tries[(iss.input as { match?: unknown } | null)?.match === "all" ? 1 : 0]?.find((e) => e.code === "custom");
        return own?.message ?? explain(iss.input);
      },
    })
    .describe("One condition, or { match: \"all\", conditions } for two or more that must all hold. For either one, write two triggers.")
    .superRefine((w, ctx) => {
      const refused = refusalOf(keys ? keysAsOne(w) : w);
      if (refused) ctx.addIssue({ code: "custom", message: refused });
    })
    // A setting the measure doesn't take is dropped, never stored.
    .transform((w) => declaredOnly(w as When));
}

/** The one form a model fills for any measure (F2-1): every field any measure takes, and one line per measure. */
function conditionForm(keys: boolean, noTypedPrices: boolean) {
  const ids = STOCK_MEASURES.map((m) => m.id) as [Watch, ...Watch[]];
  const dirs = [...new Set(STOCK_MEASURES.flatMap((m) => (m.buttons ?? []).map((b) => b.is)))] as [Direction, ...Direction[]];
  // Each measure's own lines, the ones it can read (fittingVariables), where its line doesn't already name them all.
  const linesOf = (m: MeasureDef) => {
    const own = lineIds(m);
    return own.length && own.some((id) => !(m.takes ?? "").includes(id)) ? ` Lines: ${own.map(named).join(", ")}.` : "";
  };
  // Every setting any measure takes, once by its key; each measure's line says which are its own.
  const settings: Record<string, z.ZodTypeAny> = {};
  for (const d of STOCK_MEASURES.flatMap((m) => m.settings ?? [])) {
    if (settings[d.key]) continue;
    const sample = d.options?.[0]?.value ?? d.default;
    settings[d.key] = (d.date
      ? z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
      : d.options
        ? typeof sample === "boolean"
          ? z.boolean()
          : z.literal(d.options.map((o) => o.value) as [string | number, ...(string | number)[]])
        : z.number()
    ).optional();
    if (d.means) settings[d.key] = settings[d.key].describe(d.means);
  }
  if (settings.close) settings.close = z.boolean().optional().describe("true: waits for the day's close (read at 4:20 PM ET).");
  const price = noTypedPrices ? "a line or a chart key, never a typed price" : keys ? "a $ price, a line or a chart key" : "a $ price or a line";
  const perMeasure = STOCK_MEASURES.map((m) => `- ${m.id}: ${m.takes ?? m.shape}${linesOf(m)}`).join("\n");
  const schema = z.preprocess(
    withoutStrays,
    z.object({
      watch: z.enum(ids),
      is: z.enum(dirs).optional(),
      value: z.union([z.number(), z.string()]).optional(),
      // Each measure's line names its own lines; this says only what the field is.
      variable: z.string().optional().describe("The line a % or a count is measured from."),
      settings: z.object(settings).optional(),
    }),
  );
  return {
    schema,
    description: `One condition. What each measure takes, and in what unit (a field it doesn't list, leave out):\n${perMeasure}\n` + `A price's value is ${price}.`,
  };
}

/**
 * What a measure can't read, dropped before the form checks it: a setting it doesn't take, and a `variable`
 * beside a measure with none, and "above" on a measure with no direction (it reads its number or more). DOCU's
 * trigger runs (2026-09-28) filled every field of every condition, a line beside a typed price and another
 * measure's settings, and refusing them saved nothing in 6 of 8 runs. Any other stray `is`, and a stray `value`,
 * is refused after (it would change what the trigger means). Pure.
 */
function withoutStrays(x: unknown): unknown {
  if (!x || typeof x !== "object" || Array.isArray(x)) return x;
  const c = x as { watch?: unknown; variable?: unknown; settings?: unknown };
  const m = typeof c.watch === "string" ? MEASURES[c.watch as Watch] : undefined;
  if (!m) return x;
  const out: Record<string, unknown> = { ...(x as Record<string, unknown>) };
  // A measure with no direction reads its number or more: "above" says what it already means (volume 2 = twice or
  // more), so it is dropped; any other direction would change it, and is refused after (the second read of #1319).
  if (!m.buttons && out.is === "above") delete out.is;
  // A line or a filing a price, a trend, a fund or a filing reads in `value`, sent in `variable` alone: it is the value.
  if (m.variables?.mode === "replace" && out.value == null && typeof out.variable === "string") out.value = out.variable;
  if (m.variables?.mode !== "from") delete out.variable;
  if (c.settings && typeof c.settings === "object") {
    const keys = new Set((m.settings ?? []).map((d) => d.key));
    const kept = Object.fromEntries(Object.entries(c.settings as Record<string, unknown>).filter(([k]) => keys.has(k)));
    if (Object.keys(kept).length) out.settings = kept;
    else delete out.settings;
  }
  return out;
}

/** A line as the form names it: its id, and for one read from our position, what it is ("entry (what we paid)"). */
function named(id: string): string {
  const v = variableDef(id as VariableId);
  return v.position ? `${id} (${v.words})` : id;
}

/** The lines a measure reads (not a filing's kinds): its fitting variables' ids. */
function lineIds(m: MeasureDef): string[] {
  return m.id === "filing" ? [] : fittingVariables(m).map((o) => o.id);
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
  // The branch checks what the one form sent (F2-1): the model reads the measure's line (`m.takes`), never the branch.
  const shape: Record<string, z.ZodTypeAny> = { watch: z.literal(m.id) };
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

/** A name as a model may spell it: any case, no spaces or punctuation but the decimal point ("item 5.02", "SMA50"). */
const choiceKey = (s: string): string => s.toLowerCase().replace(/[^a-z0-9.]/g, "");

/**
 * A choice (a line, a filing) named as a person would ("item 5.02", "form S-3", "anything material", "SMA50"):
 * the catalog's id it names, by the id, the code after its colon, its label or its chip. Null when none.
 */
function choiceNamed(m: MeasureDef, sent: string): VariableId | null {
  const k = choiceKey(sent);
  const hit = (m.variables?.options ?? []).find((o) =>
    [o.id, o.id.split(":")[1] ?? "", o.label, variableDef(o.id).chip].some((n) => n && choiceKey(n) === k),
  );
  return hit ? hit.id : null;
}

/** The form with each choice it names written as the catalog's id; anything else as it was sent. */
function withChoicesNamed<C extends { watch: string; value?: unknown; variable?: unknown }>(c: C): C {
  const m = MEASURES[c.watch as Watch];
  if (!m) return c;
  const out = { ...c };
  if (typeof c.value === "string" && !isChartKey(c.value) && choiceInValue(m)) out.value = choiceNamed(m, c.value) ?? c.value;
  if (typeof c.variable === "string" && m.variables?.mode === "from") out.variable = choiceNamed(m, c.variable) ?? c.variable;
  return out;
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

/** What each On fire choice does, for whoever writes one: said once, in the tool's `FireMode` definition. */
const FIRE_MODE_WORDS =
  "Who acts when it fires. Leave it out for the usual: a review waits for the next morning review (NEXT_MORNING, Flag for Review), anything else goes to an agent right away (ASK_NOW, Send to Agent). ASK_NOW on a review that can't wait: a sharp drop, a broken level, a milestone. DO_IT (Auto-sell): the sale goes in at this line with no agent deciding. Only the owner makes a buy, add or trim automatic.";

export const triggerActionSchema = z.enum(["REVIEW", "EXIT", "ENTER", "ADD", "TRIM", "STOP_WATCHING"]);

/**
 * What each action does when its trigger fires, for whoever writes one (expert review 4.1): the action is the
 * order, and the note only explains it. MU's add line carried "do not add before the report… I want a review" and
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
    playbook: z.enum(["WATCH"]).optional().describe("WATCH when this trigger is one of the stock's playbook's watch triggers, its prices from the chart. Moving the stock to another playbook takes those off; a trigger you write yourself stays. Leave it out on any other trigger."),
  });

export const triggersInputArraySchema = z
  .array(triggerInputSchema)
  .max(20)
  .describe(
    "Structured triggers attached to this thesis. Each is a (predicate, action, rationale) tuple the router evaluates deterministically. Capped at 20 per thesis to keep the matching loop bounded.",
  );

/** An edit's new condition (g-edit-condition): the add's shape, replacing the old one whole. */
export const EDIT_CONDITION = "A new condition, replacing the old one whole: to add volume to a buy, send the buy's condition and the volume together.";

/** Each action, said once: the tool's `Action` definition, which an add and an edit both name. */
export const actionField = triggerActionSchema.meta({ id: "Action", description: TRIGGER_ACTION_WORDS });
/** Each On fire choice, said once: the tool's `FireMode` definition. Optional on every trigger, and named as such, so a use is a plain `$ref`. */
export const fireModeField = z.enum(FIRE_MODES).optional().meta({ id: "FireMode", description: FIRE_MODE_WORDS });

/**
 * The names a trigger's fields had before adding and changing shared theirs (expert review F2-2), read as the
 * new ones: a model that still sends them is understood. Pure.
 */
const OLD_NAMES: Readonly<Record<string, string>> = { predicate: "condition", rationale: "reason", fireMode: "fire_mode" };
export function withToolNames(x: unknown): unknown {
  if (!x || typeof x !== "object" || Array.isArray(x)) return x;
  const o: Record<string, unknown> = { ...(x as Record<string, unknown>) };
  for (const [old, now] of Object.entries(OLD_NAMES)) {
    if (o[old] !== undefined && o[now] === undefined) o[now] = o[old];
    delete o[old];
  }
  return o;
}

/**
 * An edit in the tool's words: the old names, and the old `price`: a chart key read as `value`, a number as
 * `level`, the unit it promised (a price), so on a trigger that isn't on a price it is refused as `level` is. A
 * number sent as text ("320") is the number. Before, `price: 320` on an edit changed nothing and said "wording
 * updated" (the second read of #1319); read as a bare `value` it set a volume multiple to 320 (the third). Pure.
 */
function editWithToolNames(x: unknown): unknown {
  const o = withToolNames(x);
  if (!o || typeof o !== "object" || Array.isArray(o)) return o;
  const e = { ...(o as Record<string, unknown>) };
  const numeric = (v: unknown) => (typeof v === "string" && /^\s*\$?-?\d+(\.\d+)?\s*$/.test(v) ? Number(v.replace(/[$\s]/g, "")) : v);
  if (e.price !== undefined && e.value === undefined && e.level === undefined) {
    const p = numeric(e.price);
    if (typeof p === "number") e.level = p;
    else e.value = p;
  }
  delete e.price;
  e.value = numeric(e.value);
  if (e.value === undefined) delete e.value;
  return e;
}

type ConditionSchema = ReturnType<typeof predicateInputSchema>;

/**
 * A trigger an agent adds, in the tool's words (expert review F2-2): its condition, what it does, who acts and
 * why. Read onto the stored names (`predicate`, `rationale`, `fireMode`) for the save.
 */
export function triggerAddSchema<E extends z.ZodRawShape>(condition: ConditionSchema, extra?: E) {
  return z
    .preprocess(
      withToolNames,
      z.object({
        condition,
        action: actionField,
        fire_mode: fireModeField,
        reason: z.string().min(1).describe("Why, in one sentence: the note the owner reads. What happens when it fires is its action and fire mode, never this note."),
        ...((extra ?? {}) as E),
      }),
    )
    .transform((t) => {
      const { condition: predicate, fire_mode, reason, ...rest } = t as Record<string, unknown> & { condition: When; fire_mode?: string; reason: string };
      return { ...rest, predicate, rationale: reason, ...(fire_mode ? { fireMode: fire_mode as (typeof FIRE_MODES)[number] } : {}) } as {
        predicate: When;
        action: z.infer<typeof triggerActionSchema>;
        rationale: string;
        fireMode?: (typeof FIRE_MODES)[number];
      } & { [K in keyof E]?: z.infer<E[K]> };
    });
}

/** What the save reads from an edit: the stored names, a chart key in `price`, an old unit's name kept as the unit it promised. */
export type TriggerEdit = {
  id: string;
  condition?: When;
  value?: number;
  price?: string;
  level?: number;
  pct?: number;
  days?: number;
  close?: boolean;
  action?: z.infer<typeof triggerActionSchema>;
  fire_mode?: (typeof FIRE_MODES)[number];
  rationale?: string;
};

/**
 * One change to a trigger, by id: the ONE shape for every caller that edits a trigger (expert review F2-2). It
 * sends the id and only what changes: a new number, whether it waits for the close, what it does, who acts, a
 * reason, or a whole new condition, under the names an add uses. With `keys`, a price's new number is a chart
 * key that code prices; `typedPrices` false says a price never takes a typed number (the save refuses one with
 * the fix). An old name (`rationale`, `fireMode`, `level`, `pct`, `days`, `price`) still reads. Two hand-written
 * copies drifted on 2026-09-11 (the writer's `action` was a free string, update_thesis's the enum) and a PRAX
 * refresh passed the writer's check, then failed at save with no retry (DAV-257).
 */
export function triggerEditSchema(condition: ConditionSchema, opts: { keys?: boolean; typedPrices?: boolean } = {}) {
  const typed = opts.typedPrices !== false;
  const notANumber = (input: unknown) =>
    `\`value\` takes a new number${opts.keys ? " or a chart key ({swingLow})" : ""}; ${JSON.stringify(input)} is neither. To put the trigger on a line (sma50), send a new \`condition\`.`;
  const number = opts.keys
    ? z.union([z.number(), z.string().regex(CHART_KEY, { error: (iss) => notANumber(iss.input) })], { error: (iss) => notANumber(iss.input) })
    : z.number({ error: (iss) => notANumber(iss.input) });
  const unit = opts.keys
    ? typed
      ? "a price as a number or a chart key ({swingLow}), which code prices from today's chart; a % or a multiple, or a count of days, as a number"
      : "a price as a chart key ({swingLow}), which code prices from today's chart, never a typed number; a % or a multiple, or a count of days, as a number"
    : "in the trigger's own unit: a price, a %, a multiple or a count of days";
  return z
    .preprocess(
      editWithToolNames,
      z.looseObject({
        id: z.string().describe("The trigger's id, as shown on the thesis."),
        condition: condition.optional().describe(EDIT_CONDITION),
        value: number.optional().describe(`A new number: ${unit}. To put a price on a line (the 50-day average), send a new condition.`),
        close: z.boolean().optional().describe("true: it waits for the day's close (read at 4:20 PM ET); false: it fires during the day."),
        // The action's words are its definition's, on the add: a named schema behind `.optional()` renders as `allOf`.
        action: triggerActionSchema.optional(),
        fire_mode: fireModeField,
        reason: z.string().optional().describe("Your reason, needed when the number or the condition changes."),
      }),
    )
    .transform(({ reason, value, ...rest }): TriggerEdit => ({
      ...(rest as Omit<TriggerEdit, "value" | "rationale">),
      ...(isChartKey(value) ? { price: value } : typeof value === "number" ? { value } : {}),
      ...(reason !== undefined ? { rationale: reason } : {}),
    }));
}

/** The chat's and update_thesis's edit: a typed number, no chart key. */
export const editTriggerOpSchema = triggerEditSchema(predicateInputSchema());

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
