/**
 * decision.ts — the compact `submit_thesis` decision contract for the V2
 * thesis-writer (THESIS_WRITER_V2).
 *
 * The research model researches the stock and finishes by calling
 * submit_thesis with THIS object: every thesis field (the company, the
 * belief, the opinion, the KPIs, the bull and bear cases) and the playbook
 * it names, no trigger. The save writes the playbook's watch triggers,
 * priced from the chart, and the writer tailors them with edit_triggers
 * after it. Nothing is parsed out of prose: a field the model leaves out is
 * refused by name, never dropped unseen.
 * validateThesisDecision() returns itemized errors the model repairs in its
 * next step.
 * That repair loop replaces the V1 failure mode where a 25k-char
 * record_thesis payload bounced off Zod and cost ~3 minutes of full
 * regeneration per bounce.
 *
 * Field names mirror record_thesis / update_thesis args 1:1 so the persist
 * phase can splat them through without a mapping layer.
 */

import { z } from "zod";
import { zodSchema, type Schema } from "ai";
import { thesisFields } from "@/lib/agent/tools/thesis-fields";
import { NO_SETUP_FITS, SETUP_IDS } from "@/lib/agent/knowledge/setups";
import { closestGicsSubIndustries, gicsSubIndustriesBySectorText, gicsSubIndustryNamed } from "@/lib/universe/gics";

/** The fields the writer shares with record_thesis and update_thesis, defined once. */
const W = thesisFields();

/**
 * The submit_thesis tool's input schema. The tool is not sent in Anthropic's
 * strict mode, on purpose (makeSubmitThesisTool in run-thesis-writer.ts says
 * why), so this schema guides the model and does not bind it. It carries no
 * string-length or number-range limits; those are in the words here and in
 * validateThesisDecision below, which hands a refused field back with the
 * reason.
 */
export const thesisDecisionSchema = z.object({
  direction: W.direction,
  rationale: z
    .string()
    .describe("This run's note on the stock's Activity, by How you write: what you found about the company and what you decided. The opinion holds the full view, so the note stays short."),
  company: W.company.optional(),
  sub_industry: W.sub_industry.optional(),
  setup_id: W.setup_id.optional(),
  catalyst_date: W.catalyst_day.optional(),
  core_belief: W.core_belief.optional(),
  outlook: W.outlook.optional(),
  opinion: W.opinion.optional(),
  kpis: W.kpis.optional(),
  kpis_struck: W.kpis_struck.optional(),
  bull_case: W.bull_points.optional(),
  bear_case: W.bear_points.optional(),
  conviction: W.conviction.optional(),
  conviction_rationale: W.conviction_rationale.optional(),
  prior_exit_acknowledgment: W.prior_exit.optional(),
  // Three flat fields, not one object: Claude wrote the object's fields as nested parameter tags and the call failed
  // (TMO, MP, NAVN, AVAV; 4 of 15 Writer runs that set it), as watch_stock's review_* fields never do.
  review_after_next_report: z
    .boolean()
    .optional()
    .describe(
      "Keep a view with no buy yet and set the Review that brings the stock back, instead of a pass: true for a Review the day after the stock's next report. Or review_after_event; with either, review_why.",
    ),
  review_after_event: z
    .boolean()
    .optional()
    .describe(
      "True for a Review the day after the stock's event date, with review_why: give that date in catalyst_date. For a plain date with no event (an investor day, a conference), add a review on the day after it with edit_triggers after the save, once the day has said something ({ watch: 'from_date', is: 'on', settings: { date: 'YYYY-MM-DD' } }).",
    ),
  review_why: z.string().optional().describe("What the Review is for: what you would look for then, in a sentence."),
});

/**
 * The Holding refresh's: the playbook is optional, and leaving it out keeps the stock's. Naming another of the
 * analyst's playbooks, or NONE, switches the holding: the save takes the old playbook's lines for a holding off and
 * writes the new one's, and the floor stays (g-who-moves; update_thesis, `switchesHolding`).
 */
export const heldDecisionSchema = thesisDecisionSchema.extend({
  setup_id: W.setup_id_or_none
    .optional()
    .describe(
      "The playbook that manages this holding, chosen as your instructions say. Leave it out to keep the one it has; NONE only when no playbook can manage the trade. " +
        "Naming another takes the old playbook's lines for a holding off and puts the new one's on, priced from today's chart; the floor stays where it is.",
    ),
});

/** The save's Review, as the decision carries it. */
export type ReviewFields = Pick<z.input<typeof thesisDecisionSchema>, "review_after_next_report" | "review_after_event" | "review_why">;

/** The decision as the model wrote it: the Holding refresh's may name NONE. */
export type ThesisDecisionInput = Omit<z.input<typeof thesisDecisionSchema>, "setup_id"> & { setup_id?: z.input<typeof heldDecisionSchema>["setup_id"] };

/**
 * The playbooks an analyst's stocks may be traded on: the owner's Setups setting on the analyst (`AgentConfig.setupIds`),
 * in catalog order. Empty with none set: the whole catalog. The Writer's submit_thesis and edit_triggers' setup_id
 * both read it here.
 */
export const analystPlaybookIds = (setupIds: readonly string[] | null | undefined): string[] => SETUP_IDS.filter((id) => (setupIds ?? []).includes(id));

/** The refusal of a playbook off the analyst's list: the setting, and the playbooks on it. */
export const notTheAnalystsPlaybook = (ids: readonly string[]): string =>
  `Your analyst's playbooks are ${ids.join(", ")}, the owner's Setups setting on the analyst; name one of them.`;

/**
 * submit_thesis's input: the decision schema, the held stock's for the Holding refresh. The SDK parses the call with it,
 * dropping a field it doesn't have. With the analyst's playbooks, setup_id offers only those (and NONE on a holding),
 * and another is refused by name (expert review F3, g-writer-playbook-list). An analyst with none set uses the whole catalog.
 */
export function submitThesisInput(held = false, setupIds: readonly string[] = []): Schema<ThesisDecisionInput> {
  const base = held ? heldDecisionSchema : thesisDecisionSchema;
  const own = analystPlaybookIds(setupIds);
  if (!own.length) return zodSchema(base) as unknown as Schema<ThesisDecisionInput>;
  const ids = held ? [...own, NO_SETUP_FITS] : own;
  const field = z
    .enum(ids as [string, ...string[]], { error: () => notTheAnalystsPlaybook(ids) })
    .optional()
    .describe(base.shape.setup_id.description ?? base.shape.setup_id.unwrap().description ?? "");
  return zodSchema(base.extend({ setup_id: field })) as unknown as Schema<ThesisDecisionInput>;
}

/** What the save asks after refusing fields of a decision (lib/agent/run-thesis-writer.ts). */
export const FIX_THESE_FIELDS = "Fix these fields and save again; your research note stands as written.";

/** What the save says to a PASS sent with a Review (and to a recorded PASS with its reviews, in today's words: lib/agent/yardstick/todays-words.ts). */
export const PASS_TAKES_NO_LOOK = "review_after_next_report / review_after_event: a PASS takes none. A view you would come back to is LONG or SHORT with no buy and this Review; or pass with none.";

/**
 * The Review the save's review_* fields write (once look_again, then review), as watch_stock writes one: the day after the
 * next report, or the day after the stock's event date (its catalystDate, so it
 * follows a re-dated event). Each fires once and has a slot of its own: a
 * review clock counts from the last review and slides with every note.
 * Null with none.
 */
export function lookAgainTrigger(d: ReviewFields): Record<string, unknown> | null {
  if (!d.review_after_next_report && !d.review_after_event) return null;
  const predicate = d.review_after_next_report ? LOOK_AFTER_REPORT : LOOK_AFTER_EVENT;
  return { action: "REVIEW", predicate, rationale: (d.review_why ?? "").trim() };
}

/** "Review if within 1 day after earnings". */
export const LOOK_AFTER_REPORT = { watch: "report", is: "after", value: 1 } as const;
/** "Review 1 day after the event date". */
export const LOOK_AFTER_EVENT = { watch: "from_date", is: "after", value: 1, variable: "event" } as const;

/** A decision that passed validation. */
export interface ValidatedThesisDecision extends ThesisDecisionInput {
  /** What the save will go without, and why: each goes on the stock as a "Not applied" line. */
  dropped?: DroppedItem[];
  /**
   * What the app fixed on the way in, in words — a conviction stored one
   * tier down, a trigger it couldn't read. Appended to the saved rationale
   * so the fix is visible on the stock, never silent (DAV-316).
   */
  notes?: string[];
}

export interface DecisionValidationOpts {
  /** mint = record_thesis; refresh = update_thesis. */
  mode: "mint" | "refresh";
  /** Status of the existing thesis on refresh (null on mint). */
  existingStatus?: string | null;
  /** Live price from the pull phase, when available. */
  currentPrice?: number | null;
  /** The sub-industry the owner set on the stock, by name: the save keeps it (expert review 1.14-3). */
  ownerSubIndustry?: string | null;
  /** On a refresh, the decision's fields the thesis already has, by name (`company`, `kpis`…): one left out keeps what is saved (ER-149). */
  stored?: readonly string[];
}

export interface DecisionValidationResult {
  ok: boolean;
  errors: string[];
  decision?: ValidatedThesisDecision;
}

/**
 * The writer's own rules for a submit_thesis call: what a decision must say
 * (belief, conviction).
 * The save's rules are NOT copied here — the submit step runs record_thesis /
 * update_thesis itself in check-only mode right after this
 * (checkDecisionAgainstSave in run-thesis-writer.ts). A copy drifted twice:
 * PRAX 09-11, FIVE and DOCU 09-15.
 */
export function validateThesisDecision(
  input: ThesisDecisionInput,
  opts: DecisionValidationOpts,
): DecisionValidationResult {
  const errors: string[] = [];
  const notes: string[] = [];
  // A shallow copy: the fixes below (a conviction stored one tier down)
  // land on the decision that is saved, not on the model's argument object.
  const d: ThesisDecisionInput = { ...input };
  const directional = d.direction === "LONG" || d.direction === "SHORT";

  if (!d.rationale || d.rationale.trim().length < 20) {
    errors.push("rationale: required, ≥20 chars — state the decision in your own voice.");
  }

  // ── Where the company sits in GICS (expert review 1.14-8): the owner's pick is theirs ──
  // One left out keeps what is saved; the quarterly sweep fills a stock still empty.
  // The name is matched in any case and punctuation and saved as S&P and MSCI write it (F2-4). A blank one is left out.
  // One not on the list comes back with the owner's pick when there is one, else the closest by spelling and every
  // name by sector, so the refusal always holds the right one (a retired name like "Railroads" spells like none).
  if (d.sub_industry !== undefined && d.sub_industry.trim() === "") delete d.sub_industry;
  if (d.sub_industry !== undefined) {
    const named = gicsSubIndustryNamed(d.sub_industry);
    if (named) d.sub_industry = named;
    else if (opts.ownerSubIndustry) errors.push(`sub_industry: "${d.sub_industry}" isn't a GICS sub-industry, and the owner set this stock's to "${opts.ownerSubIndustry}", which the save keeps; send "${opts.ownerSubIndustry}" or leave it out.`);
    else
      errors.push(
        `sub_industry: "${d.sub_industry}" isn't a GICS sub-industry. Closest by spelling, which may not be right: ${closestGicsSubIndustries(d.sub_industry).map((n) => `"${n}"`).join(", ")}. Pick the one the company is from the list, as S&P and MSCI write it:\n${gicsSubIndustriesBySectorText()}`,
      );
  }
  if (opts.ownerSubIndustry && d.sub_industry && gicsSubIndustryNamed(d.sub_industry) && d.sub_industry !== opts.ownerSubIndustry) {
    errors.push(`sub_industry: the owner set this stock's sub-industry to "${opts.ownerSubIndustry}", and the save keeps theirs; send "${opts.ownerSubIndustry}".`);
  }

  // A playbook whose lines read the event date saves with none: those lines stay off, and the save names them
  // (playbookWatchTriggers), as it names a line the chart can't price.
  if (d.catalyst_date && Number.isNaN(Date.parse(d.catalyst_date))) {
    errors.push(`catalyst_date: "${d.catalyst_date}" is not a parseable date — use ISO YYYY-MM-DD.`);
  }
  // max_hold_days is gone (DAV-195 L8). "This has been open long enough"
  // is the review cadence on the ladder —
  // visible and editable, unlike a column that fed a template once at mint
  // and then drifted from it.

  // The setup is whatever the decision names: no check reads it. A buy may be
  // saved with no setup, and a setup off the seat's list is accepted as named.
  // A buy's chase cap is in the trigger itself ("… and below $C"), and the
  // setup's sale rules are read on the sale the buy names (place_trade's
  // widestStopProblem and normalDayLine), never on a watch's Stop watching line.

  // A Review on the save keeps a view: one of its two, with why, on a LONG or SHORT.
  if (d.review_after_next_report || d.review_after_event || d.review_why?.trim()) {
    if (!d.review_after_next_report === !d.review_after_event) errors.push("review_after_next_report / review_after_event: give one of them as true, with review_why.");
    else if (d.review_after_event && !d.catalyst_date) errors.push("review_after_event: give the event's date in catalyst_date; for a plain date with no event (an investor day, a conference), add a review on the day after it with edit_triggers after the save, once the day has said something ({ watch: 'from_date', is: 'on', settings: { date: 'YYYY-MM-DD' } }).");
    if (!d.review_why?.trim()) errors.push("review_why: say what the Review is for, in a sentence.");
    if (d.direction === "PASS") errors.push(PASS_TAKES_NO_LOOK);
  }

  if (directional) {
    // ── Belief fields ─────────────────────────────────────────────────
    // A refresh is an edit (ER-149): a field left out keeps what is saved, as update_thesis writes only what it is sent.
    // A field sent is checked as on a new thesis; one the thesis doesn't have yet is required.
    const kept = (field: keyof ThesisDecisionInput) => opts.mode === "refresh" && d[field] === undefined && !!opts.stored?.includes(field);
    if (!kept("company") && (!d.company || d.company.trim().length < 20)) {
      errors.push("company: required for LONG/SHORT, at least 20 characters. What the company sells, to whom and how it makes money, in three or four sentences. On a refresh, leave it out to keep the saved one.");
    }
    if (!kept("core_belief") && (!d.core_belief || d.core_belief.trim().length < 10)) {
      errors.push("core_belief: required for LONG/SHORT. Why the business is worth owning, in two or three plain sentences: never a stock price, a target or a date.");
    }
    if (!kept("kpis") && (!d.kpis || d.kpis.filter((a) => a.trim().length > 0).length < 2)) {
      errors.push("kpis: at least two lines required for LONG/SHORT (two to four is the aim). Each is a number the company reports or a named event, with the reading that says we are on track, the reading that says we are wrong, and when it is read.");
    }
    if (!kept("bull_case") && (!d.bull_case || d.bull_case.filter((b) => b.trim().length > 0).length < 2)) {
      errors.push("bull_case: at least two lines required for LONG/SHORT (three to five is the aim).");
    }
    if (!kept("bear_case") && (!d.bear_case || d.bear_case.filter((b) => b.trim().length > 0).length < 2)) {
      errors.push("bear_case: at least two lines required for LONG/SHORT, on a LONG too (three to five is the aim).");
    }

    // ── Conviction Expression v4 ──────────────────────────────────────
    if (!kept("conviction") && !d.conviction) {
      errors.push("conviction: required for LONG/SHORT — HIGH, MEDIUM or LOW: how confident you are in the outlook and its reasons.");
    }
    if (!kept("conviction_rationale") && (!d.conviction_rationale || d.conviction_rationale.trim().length === 0)) {
      errors.push("conviction_rationale: required — the judgment in plain speech, not a paraphrase of the bull case.");
    }
    // What it expects of the stock is the Writer's main judgment: never left out, never guessed from the direction.
    if (!kept("outlook") && !d.outlook) {
      errors.push("outlook: required for LONG/SHORT — BULLISH, NEUTRAL or BEARISH: what you expect of the stock from here.");
    }
    if (!kept("opinion") && (!d.opinion || d.opinion.trim().length === 0)) {
      errors.push("opinion: required. Your full view of the stock at today's price: two or three sentences that stand alone, then the reasoning with its numbers.");
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    decision: { ...d, notes: notes.length ? notes : undefined },
  };
}

/** What a save went without, and why: written on the stock as a "Not applied" line (`fieldChanges.notApplied`, as update_thesis writes). */
export interface DroppedItem {
  field: string;
  why: string;
  reason: string;
}

/** A playbook watch trigger the save didn't write, and why (its key had no number on the chart). */
export function notWrittenTrigger(ref: string, sentence: string, why: string): DroppedItem {
  return { field: "triggers", why: `the playbook's ${ref}, ${sentence}`, reason: why };
}

