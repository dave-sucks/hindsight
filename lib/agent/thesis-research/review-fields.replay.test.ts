/**
 * The save's Review is three flat fields, not one object (ER-110).
 *
 * Production, Dec 9: NAVN (run cmxgrhlqj000908jqop0hmm6a) and AVAV (cmxgrhq2g000d08jq4oa15rr2), both PEAD mints.
 * Each Writer's first submit_thesis sent the object's first field as a nested parameter tag inside a string and
 * its `why` at the top level; the SDK refused it ("expected object, received string") and the second call
 * carried the object. As recorded: `"review": "\n<parameter name=\"after_next_report\">true"` and `"why": "…"` beside it.
 * The same call failed for TMO (Nov 20) and MP (Nov 25) as look_again: 4 of the 15 Writer runs that set the field,
 * and the only object the schema had. The accepted calls below are theirs, verbatim in the fields this is about.
 */
import { submitThesisInput, validateThesisDecision, lookAgainTrigger, type ThesisDecisionInput } from "./decision";
import { inTodaysWords } from "@/lib/agent/yardstick/todays-words";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { ModelMessage } from "ai";

const NAVN_WHY =
  "Check whether revenue growth held above 35%, non-GAAP margin expanded further, and EPS estimates were revised up in the weeks after this report — the three things that would confirm the drift is working and the case is on track.";
const AVAV_WHY =
  "Retest the case at next report (quarter ending Jan 2027): did non-GAAP EPS, gross margin and funded backlog continue the Q2 trajectory, and did FY27 guidance hold or improve?";

/** The second, accepted call as recorded. */
const secondCall = (why: string) => ({ direction: "LONG", setup_id: "PEAD", review: { after_next_report: true, why } });

const belief = {
  rationale: "Report-day drift: the beat came from the business.",
  core_belief: "The report reset the numbers higher and the market is still catching up.",
  outlook: "BULLISH",
  opinion: "Buy the drift above the report day's middle.",
  kpis: ["Revenue growth above 30%", "Non-GAAP operating margin expanding"],
  company: "Navan sells a combined business travel booking and expense management platform to companies of every size.",
  bull_case: ["Estimates keep rising after the report.", "Margins expand as the platform scales."],
  bear_case: ["Growth decelerates below 25%.", "The drift fails in a risk-off market."],
  conviction: "MEDIUM",
  conviction_rationale: "A clean beat in a risk-off tape.",
} as const;
const opts = { mode: "mint" as const, existingStatus: null, currentPrice: 33.84 };
const said = (t: Record<string, unknown> | null) => sentenceOf(triggerInputSchema.parse(t) as unknown as Trigger);
const parse = async (input: unknown, held = false) => (await submitThesisInput(held).validate!(input)) as { success: boolean; value?: ThesisDecisionInput; error?: Error };

describe("the save's Review, flat (ER-110: NAVN and AVAV, Dec 9)", () => {
  it("the schema the Writer is sent has no object field left to nest: each is a word, a number, a yes/no or a list", async () => {
    for (const held of [false, true]) {
      const props = ((await submitThesisInput(held).jsonSchema) as { properties: Record<string, { type?: string }> }).properties;
      expect(Object.entries(props).filter(([, p]) => p.type === "object").map(([k]) => k)).toEqual([]);
      expect(props).toHaveProperty("review_after_next_report.type", "boolean");
      expect(props).toHaveProperty("review_after_event.type", "boolean");
      expect(props).toHaveProperty("review_why.type", "string");
    }
  });

  it.each([
    ["NAVN", NAVN_WHY],
    ["AVAV", AVAV_WHY],
  ])("%s: the accepted call, in today's words, parses, validates and writes the same Review the save wrote", async (ticker, why) => {
    const recorded = { ...belief, ...secondCall(why) };
    const messages: ModelMessage[] = [{ role: "assistant", content: [{ type: "tool-call", toolCallId: `${ticker}-2`, toolName: "submit_thesis", input: recorded }] }];
    const keys = Object.keys(((await submitThesisInput(false).jsonSchema) as { properties: object }).properties);
    const [today] = inTodaysWords(messages, { keysOf: (t) => (t === "submit_thesis" ? keys : null) });
    const input = (today.content as Array<{ input: Record<string, unknown> }>)[0].input;
    expect(input).toMatchObject({ review_after_next_report: true, review_why: why });
    expect(input).not.toHaveProperty("review");

    const parsed = await parse(input);
    expect(parsed.success).toBe(true);
    const v = validateThesisDecision(parsed.value!, opts);
    expect(v.errors).toEqual([]);
    const look = lookAgainTrigger(v.decision!);
    expect(look).toEqual({ action: "REVIEW", predicate: { watch: "report", is: "after", value: 1 }, rationale: why });
    expect(said(look)).toBe("Review if within 1 trading day after the report's first trading day");
  });

  it("the flat fields keep the object's rules: one of the two, with why, never on a PASS", async () => {
    const decide = async (extra: Record<string, unknown>) => validateThesisDecision((await parse({ ...belief, direction: "LONG", ...extra })).value!, opts).errors;
    expect(await decide({ review_why: NAVN_WHY })).toEqual(["review_after_next_report / review_after_event: give one of them as true, with review_why."]);
    expect((await decide({ review_after_next_report: true })).join()).toMatch(/^review_why/);
    expect((await decide({ review_after_event: true, review_why: AVAV_WHY })).join()).toMatch(/^review_after_event: give the event's date in catalyst_date/);
    expect(await decide({})).toEqual([]);
  });
});
