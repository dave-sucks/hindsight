/**
 * thesis-fields.ts — the thesis fields, defined once (step 5 of
 * docs/plans/AGENT_ARCHITECTURE.md, part 3).
 *
 * record_thesis, update_thesis and the writer's submit_thesis take the same
 * fields. Each was defined three times, and the three copies said different
 * things (record_thesis's conviction ran 1,399 characters, update_thesis's
 * 587). Now each field is defined here, once; a tool picks the fields it
 * takes and marks them optional or nullable.
 *
 * A description says what the field is and what the save does with it. How
 * to choose a value is not here: when a value is wrong, the tool's reply says
 * why (thesis-belief.ts for the belief fields, record_thesis and
 * update_thesis for conviction, the trigger ops for a refused trigger edit).
 */
import { z } from "zod";
import { NO_SETUP_FITS, SETUP_IDS } from "@/lib/agent/knowledge/setups";

const citation = z
  .object({
    url: z.string().optional(),
    title: z.string().optional(),
    domain: z.string().optional(),
    kind: z.enum(["STRUCTURED", "WEB"]).optional(),
  })
  .describe("Citation chip (one URL or [STRUCTURED:...] reference).");

const sectionBullets = z
  .object({ bullets: z.array(z.object({ text: z.string(), citation: citation.optional() })) })
  .describe("Bulleted list, one citation per bullet.");

/** The trigger edits, worded once for update_thesis and the writer's submit_thesis (their shapes come from lib/agent/triggers/schema.ts). */
export const TRIGGER_EDITS = {
  ladder: "The new thesis's triggers: its buy, its floor and anything else it should act on, one trigger each. A watch gets nothing it is not given here.",
  add: "Triggers to add. They stack: a stock keeps every buy, add, trim and Review you give it, two at two prices included. It keeps one floor, one sale on the close and one upside sale: a new one replaces the one it has, and the reply says so. A trigger that says exactly what one already says (the same condition and action) changes that one.",
  edit: "Changes, each by the trigger's id with only what changes: a new number, whether it waits for the close, what it does, who acts, a reason, or a whole new condition. A new number or condition needs a reason.",
  remove: "Triggers to remove, by id.",
} as const;

/** The four verdicts a review ends with. */
export const VERDICTS = ["STRONGER", "UNCHANGED", "WEAKER", "BROKEN"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** What we expect of the stock from here. */
export const OUTLOOKS = ["BULLISH", "NEUTRAL", "BEARISH"] as const;

/** How confident we are in the outlook and its reasons, lowest first. */
export const CONVICTIONS = ["LOW", "MEDIUM", "HIGH"] as const;

/** What an event date is: a day someone set (expert review 5.5-12). */
const EVENT_DAY = "The day the dated event lands, only when the company or a regulator has set that day: an FDA decision date, a scheduled vote, a data readout on a named day";
/** A guided window is no date: SRRK's "first half of 2027" was saved as Jun 30, 2027 and timed its buys to the guess. */
/** Never the next report: the report's own lines read that from the earnings calendar, and a typed copy goes stale when the company moves it (expert review 4.3-7: PANW's Nov 18 report date was still stored Dec 4). */
const EVENT_WINDOW =
  "Never the next earnings report: the report's own lines read that from the earnings calendar. A window the company guides to (\"the first half of 2027\", \"by year end\") is not a date: leave this out and name the window in the opinion. Required on the before-an-event playbook.";

export function thesisFields() {
  // The four notes went 2026-11-03: nothing read them. A sent note is kept; none is asked for.
  return {
    direction: z
      .enum(["LONG", "SHORT", "PASS"])
      .describe("LONG, SHORT, or PASS: a stock you researched and won't trade. A view you would look again at is LONG or SHORT with no buy and a review, not a PASS."),
    setup_id: z.enum(SETUP_IDS).describe("The playbook the triggers are written on: naming one puts its buy lines on the stock. The trigger run confirms a buy by it and results are grouped by it."),
    setup_id_or_none: z
      .enum([...SETUP_IDS, NO_SETUP_FITS])
      .describe(
        "The playbook the triggers are written on. The trigger run confirms a buy by it and results are grouped by it. NONE: none fits (its rows then say none); say why in the rationale. " +
          "On a stock we hold, naming a playbook writes its triggers written at the fill, one Activity line each.",
      ),
    // Checked as an ISO timestamp by a refine: `.datetime()` printed a 400-character pattern into every request (expert review F1).
    catalyst_date: z
      .string()
      .refine((v) => z.string().datetime().safeParse(v).success, { message: "An ISO timestamp, like 2027-03-15T00:00:00Z." })
      .describe(`${EVENT_DAY} (an ISO timestamp, like 2027-03-15T00:00:00Z). ${EVENT_WINDOW}`),
    catalyst_day: z.string().describe(`${EVENT_DAY} (YYYY-MM-DD). ${EVENT_WINDOW}`),
    core_belief: z
      .string()
      .describe(
        "Why the business is worth owning, in two or three plain sentences: what it does well and what has to stay true. " +
          "About the business, never the trade: no stock price, no target, no dates. The opinion holds the price.",
      ),
    company: z
      .string()
      .describe(
        "What the company sells, to whom, and how it makes money, in three or four plain sentences: the revenue mix and the deal or change that last reshaped the business, with its date. " +
          "On a refresh, leave it out unless the business has changed: the saved text stays.",
      ),
    sub_industry: z
      .string()
      .describe(
        "The company's GICS sub-industry by its name, as S&P and MSCI write it (\"Semiconductors\", \"Application Software\"): by its main business today, as its index listing has it. Send it on every save, a pass included. " +
          "The research's classification line shows the one saved and who set it: send it again unless it is wrong. One the owner set is theirs: send it as it is.",
      ),
    kpis: z
      .array(z.string())
      .describe(
        "The KPIs: two to four lines that tell us whether the belief is right. Each is one number the company reports or one named event that would end the case, " +
          "in one line of about 120 characters: what it is, the reading that says we are on track with the last reading and its period in brackets, the reading that says we are wrong, and when it is read " +
          "(\"Northwind freight bookings: on track at 10%+ a year (12% in Q3), broken under 5%. Read at each report.\"). " +
          "Every agent that reads the stock reads these lines, so what a miss would mean and where the number comes from go in the opinion and the bear case, not here. " +
          "Choose what the case truly rests on: a look after the next report finds exactly these numbers and judges the case by them. Allow for what the company has already told us: a line its own guide will cross is the wrong line. " +
          "Business readings only, never a stock price: the triggers hold the price. Replaces the stored list whole; on a refresh, leave it out to keep the saved list.",
      ),
    kpis_struck: z
      .array(
        z.object({
          kpi: z.string().describe("The KPI from the stock's last thesis, as it was written."),
          reason: z.string().describe("Why it leaves the list, in one plain sentence with its number: it missed, it is no longer what the case rests on, or its reading changed."),
        }),
      )
      .describe(
        "On a refresh, each KPI from the last thesis that is not in kpis, with why it left. Each one goes on the stock's Activity, where the owner reads it. " +
          "A KPI the report missed is the case being tested: strike it with the number that missed rather than rewrite the line. " +
          "A line that leaves kpis with no reason here is saved as dropped, on the stock's Activity, and named in the save's reply.",
      ),
    outlook: z
      .enum(OUTLOOKS)
      .describe(
        "What you expect of the stock from here. It can change with no news about the company: a rally that uses up the upside turns BULLISH into NEUTRAL. Comes with the opinion.",
      ),
    opinion: z
      .string()
      .describe(
        "Your opinion of the stock at today's price: two or three sentences that stand alone, matching the outlook, then the reasoning with its numbers and dates. " +
          "It replaces the stored opinion whole.",
      ),
    // A review's (write_note): edits to the stored opinion, as Claude Code's Edit edits a file (lib/agent/opinion-edits.ts).
    opinion_edits: z
      .array(
        z.object({
          old_text: z.string().describe("Text copied exactly from the stored opinion, enough of it to be found there once. Empty only on a stock with no opinion yet."),
          new_text: z.string().describe("What replaces it. Empty deletes it."),
        }),
      )
      .min(1)
      .describe(
        "Edits to your opinion of the stock at today's price, each { old_text, new_text }, applied in order. " +
          "Usually the opening two or three sentences, rewritten so they stand alone and match the outlook, and any reasoning this review changed, with its numbers and dates. " +
          "What you don't quote stays as it is. The reply gives the opinion as saved.",
      ),
    conviction: z
      .enum(["HIGH", "MEDIUM", "LOW"])
      .describe(
        "How sure you are of the belief as written: HIGH with a NEUTRAL outlook is a real view. Comes with conviction_rationale.",
      ),
    conviction_rationale: z.string().describe("Why you are this confident, in a few plain sentences: the evidence for the belief. A move in the price or the chart is not evidence; what the price already reflects can be part of the belief."),
    live_price: z
      .number()
      .describe(
        "The live price you read (get_stocks' price); the save uses it when its own quote fails. On an edit of a buy's number it decides which side of the price the buy sits on; with neither price that edit is refused.",
      ),
    prior_exit: z
      .string()
      .describe("One line on how this buy differs from this analyst's sale of the stock in the last 14 days. Needed only when the buy is at or above that sale's price."),

    // A review's verdict, and the earlier line a note answers (update_thesis only; a string, so a wrong word comes back by name).
    verdict: z
      .string()
      .describe(
        "Your verdict on the belief as written, by How a review ends. STRONGER: the evidence since the last review supports it more than before. UNCHANGED: nothing bore on it, a move in the price alone included. WEAKER: it goes against the belief, not fatally. " +
          "BROKEN: the belief no longer holds; it comes with the rewritten opinion.",
      ),
    answers_update_id: z
      .string()
      .describe(
        "The id of the earlier Activity line this note answers, when it answers one (the pre-report note, after the report): the [id …] at the end of that Activity line, a note or a report. Never a trigger's id: a fired trigger goes in trigger_id, and a trigger run fills in its own.",
      ),

    // The writer's research note, saved section by section.
    bull_case: sectionBullets.describe("Bull case: three to five cited bullets."),
    bear_case: sectionBullets.describe("Bear case: three to five cited bullets, on a LONG too."),
    // The Writer's own: plain lines, saved as the bullets above.
    bull_points: z
      .array(z.string())
      .describe("The bull case: three to five reasons it could work, each one claim with its number and a citation ([WEB:url] or [STRUCTURED:field]). Replaces the stored bull case whole."),
    bear_points: z
      .array(z.string())
      .describe("The bear case: three to five risks, each one claim with its number, then the sign that would show it is happening, and a citation. Name the rival or the number; \"competition\" or \"volatility\" alone is not a risk. Required on a LONG too. Replaces the stored bear case whole."),
  };
}
