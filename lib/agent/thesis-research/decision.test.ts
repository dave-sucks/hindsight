/**
 * decision.test.ts — validateThesisDecision(), the V2 writer's in-loop
 * Layer-1 pre-validation. These rules are what turns a would-be persist
 * rejection into a one-step repair inside the research loop, so the
 * accept/reject boundary is pinned hard. The decision carries no trigger:
 * the save writes the playbook's watch triggers and the writer tailors them
 * with edit_triggers after it (run-thesis-writer.ts).
 */

import { zodSchema } from "ai";
import { ratedNow } from "@/lib/replay/rated";
import {
  heldDecisionSchema,
  lookAgainTrigger,
  thesisDecisionSchema,
  validateThesisDecision,
  type ThesisDecisionInput,
} from "./decision";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { triggerSlot } from "@/lib/agent/triggers/condition/slot";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";
import type { Trigger } from "@/lib/agent/triggers/types";

const validLong: ThesisDecisionInput = {
  direction: "LONG",
  rationale: "Blackwell ramp is underpriced; the breakout is the buy.",
  setup_id: "BASE_BREAKOUT",
  core_belief:
    "NVDA prints ≥$50B data-center revenue by Q4 FY26 as Blackwell replaces Hopper at hyperscalers.",
  company: "Sells the chips most AI data centers run on, and the software that runs them; data-center revenue is most of the total.",
  kpis: ["Data-center revenue: on track at $50B+ a quarter by Q4, broken under $40B. Read at each report.", "Gross margin: on track at 70%+, broken under 68%. Read at each report."],
  bull_case: ["Blackwell replaces Hopper at every hyperscaler [WEB:https://e.com/a]", "Cloud spending guides keep rising [WEB:https://e.com/b]", "Software attach grows [WEB:https://e.com/c]"],
  bear_case: ["Customers build their own chips; sign: a hyperscaler cuts orders", "Export rules tighten; sign: a new rule names Blackwell", "Margins dip in the ramp; sign: gross margin under 70%"],
  outlook: "BULLISH",
  opinion: "The data-center ramp is not in the price yet.",
  conviction: "HIGH",
  conviction_rationale:
    "I really like this setup — the catalyst is ahead and consensus is too conservative on DC revenue.",
};

const mintOpts = { mode: "mint" as const, existingStatus: null, currentPrice: 101 };

describe("validateThesisDecision — accept paths", () => {
  it("accepts a fully-specified LONG mint, and reports no reward/risk (the house sets no target)", () => {
    const v = validateThesisDecision(ratedNow(validLong), mintOpts);
    expect(v.ok).toBe(true);
    expect(v.errors).toEqual([]);
    expect("riskReward" in v).toBe(false);
  });

  it("accepts a PASS with only a rationale (no prices, no conviction)", () => {
    const v = validateThesisDecision(ratedNow({ direction: "PASS", rationale: "No setup at current prices; revisit below the 50d around $85." }),
      mintOpts,
    );
    expect(v.ok).toBe(true);
  });

  it("accepts a LONG with no playbook named: the view stays, and its review comes after the save", () => {
    const v = validateThesisDecision(ratedNow({ ...validLong, setup_id: undefined }), mintOpts);
    expect(v.ok).toBe(true);
  });
});

describe("validateThesisDecision — belief + conviction requirements (LONG/SHORT)", () => {
  it("rejects a missing core_belief and fewer than two KPIs, by name", () => {
    const v = validateThesisDecision(ratedNow({ ...validLong, core_belief: undefined, kpis: ["only one"] }), mintOpts);
    expect(v.ok).toBe(false);
    const all = v.errors.join(" ");
    expect(all).toContain("core_belief");
    expect(all).toContain("kpis: at least two lines");
  });

  it("a HIGH conviction needs no view that differs from Wall Street: it is stored as sent", () => {
    const v = validateThesisDecision(ratedNow({ ...validLong, conviction: "HIGH", variant_view: undefined }), mintOpts);
    expect(v.ok).toBe(true);
    expect(v.decision?.conviction).toBe("HIGH");
  });

  it("allows MEDIUM conviction without a variant view", () => {
    expect(validateThesisDecision(ratedNow({ ...validLong, conviction: "MEDIUM", variant_view: undefined }), mintOpts).ok).toBe(true);
  });
});

describe("validateThesisDecision — the event date", () => {
  // g-horizons: the horizon label is retired; the before-an-event playbook is what needs its date.
  it("the before-an-event playbook needs its date; another playbook doesn't", () => {
    const v = validateThesisDecision(ratedNow({ ...validLong, setup_id: "PRE_CATALYST", catalyst_date: undefined }), mintOpts);
    expect(v.ok).toBe(false);
    // Said of the fact, not one playbook (Dave, Dec 9): its triggers read the event date.
    expect(v.errors.join(" ")).toContain("catalyst_date: this playbook's triggers read the event date");
    expect(validateThesisDecision(ratedNow({ ...validLong, setup_id: "PRE_CATALYST", catalyst_date: "2027-03-03" }), mintOpts).ok).toBe(true);
    expect(validateThesisDecision(ratedNow({ ...validLong, setup_id: "BASE_BREAKOUT", catalyst_date: undefined }), mintOpts).ok).toBe(true);
  });

  it("rejects an unparseable catalyst_date", () => {
    const v = validateThesisDecision(ratedNow({ ...validLong, catalyst_date: "next month sometime" }), mintOpts);
    expect(v.ok).toBe(false);
    expect(v.errors.join(" ")).toContain("not a parseable date");
  });
});

describe("submit_thesis carries no trigger language", () => {
  it("its schema has the thesis fields and the playbook, and no trigger or condition", () => {
    const json = JSON.stringify(zodSchema(thesisDecisionSchema).jsonSchema);
    for (const word of ['"triggers"', '"add_triggers"', '"edit_triggers"', '"remove_trigger_ids"', '"Condition"', '"predicate"', '"watch"']) expect([word, json.includes(word)]).toEqual([word, false]);
    expect(json).toContain('"setup_id"');
  });
});

describe("look_again: a view with no buy yet says when to look again, instead of a pass (SNDK 2026-11-04)", () => {
  const opts = mintOpts;
  const view = { ...validLong, setup_id: undefined };

  it("after the next report, or after the stock's event date with that date, with why: accepted", () => {
    expect(validateThesisDecision(ratedNow({ ...view, look_again: { after_next_report: true, why: "Whether the January report confirms NAND pricing." } }), opts).ok).toBe(true);
    // CORT 2026-11-19 (local-cort-writer-mint): "Review the day after the FDA decision" on Dec 17.
    expect(validateThesisDecision(ratedNow({ ...view, catalyst_date: "2026-12-17", look_again: { after_event: true, why: "The day after the FDA decision." } }), opts).ok).toBe(true);
  });

  it("neither or both, an event with no date, or no why: sent back with the fix", () => {
    expect(validateThesisDecision(ratedNow({ ...view, look_again: { why: "w" } }), opts).errors).toEqual(["look_again: give one of after_next_report or after_event, with why."]);
    expect(validateThesisDecision(ratedNow({ ...view, catalyst_date: "2026-12-17", look_again: { after_next_report: true, after_event: true, why: "w" } }), opts).ok).toBe(false);
    expect(validateThesisDecision(ratedNow({ ...view, look_again: { after_event: true, why: "w" } }), opts).errors).toEqual([
      "look_again.after_event: give the event's date in catalyst_date; for a plain date with no event (an investor day, a conference), add a review on the day after it with edit_triggers after the save, once the day has said something ({ watch: 'from_date', is: 'on', settings: { date: 'YYYY-MM-DD' } }).",
    ]);
    expect(validateThesisDecision(ratedNow({ ...view, look_again: { after_next_report: true, why: " " } }), opts).errors[0]).toMatch(/look_again\.why/);
  });

  it("a PASS takes none: the view it describes is a LONG or SHORT with this look-again", () => {
    const v = validateThesisDecision(ratedNow({ direction: "PASS", rationale: "No setup today; I would look again after the January report.", look_again: { after_next_report: true, why: "w" } }), opts);
    expect(v.errors).toEqual(["look_again: a PASS takes none. A view you would look again at is LONG or SHORT with no buy and this look-again; or pass with none."]);
  });

  it("code writes the one review: the day after the next report, or the day after the event date, never a clock that slides", () => {
    const report = lookAgainTrigger({ after_next_report: true, why: " After the report. " });
    const event = lookAgainTrigger({ after_event: true, why: "The day after the FDA decision." });
    expect(report).toEqual({ action: "REVIEW", predicate: { watch: "report", is: "after", value: 1 }, rationale: "After the report." });
    expect(event).toEqual({ action: "REVIEW", predicate: { watch: "from_date", is: "after", value: 1, variable: "event" }, rationale: "The day after the FDA decision." });
    expect([report, event].map((t) => sentenceOf(triggerInputSchema.parse(t) as unknown as Trigger))).toEqual(["Review if within 1 trading day after the report's first trading day", "Review 1 day after the event date"]);
    // Neither is a review clock: a note doesn't move it, and it never takes the stock's clock's place.
    expect([report, event].map((t) => triggerSlot(triggerInputSchema.parse(t) as unknown as Trigger))).not.toContain(triggerSlot({ action: "REVIEW", predicate: { watch: "repeat", value: 30 } } as never));
    expect(lookAgainTrigger(undefined)).toBeNull();
  });
});

describe("the Holding refresh's save may name a playbook", () => {
  it("its setup_id is optional, takes NONE, and a trigger list is parsed without it", () => {
    const json = JSON.stringify(zodSchema(heldDecisionSchema).jsonSchema);
    expect(json).toContain('"setup_id"');
    expect(json).toContain('"NONE"');
    const parsed = heldDecisionSchema.parse({ ...validLong, setup_id: "BASE_BREAKOUT", triggers: [{ action: "EXIT" }] });
    expect(parsed.setup_id).toBe("BASE_BREAKOUT");
    expect("triggers" in parsed).toBe(false);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { setup_id, ...noPlaybook } = validLong;
    expect("setup_id" in heldDecisionSchema.parse(noPlaybook)).toBe(false);
    expect(heldDecisionSchema.parse({ ...validLong, setup_id: "NONE" }).setup_id).toBe("NONE");
  });
});

describe("sub_industry: the owner's pick is kept (expert review 1.14-3)", () => {
  const base = { direction: "PASS" as const, rationale: "No playbook fits at this price; nothing to buy here today." };
  it("refuses a different pick on a stock the owner classified, with theirs", () => {
    const v = validateThesisDecision({ ...base, sub_industry: "Application Software" }, { mode: "refresh", ownerSubIndustry: "Systems Software" });
    expect(v.ok).toBe(false);
    expect(v.errors[0]).toMatch(/send "Systems Software"/);
  });
  it("accepts the owner's pick sent back, and a save that leaves it out", () => {
    expect(validateThesisDecision({ ...base, sub_industry: "Systems Software" }, { mode: "refresh", ownerSubIndustry: "Systems Software" }).ok).toBe(true);
    expect(validateThesisDecision(base, { mode: "refresh", ownerSubIndustry: "Systems Software" }).ok).toBe(true);
  });
  it("keeps the owner's pick sent back in another case, and saves it as S&P writes it", () => {
    const v = validateThesisDecision({ ...base, sub_industry: "systems software" }, { mode: "refresh", ownerSubIndustry: "Systems Software" });
    expect(v.ok).toBe(true);
    expect(v.decision?.sub_industry).toBe("Systems Software");
  });
});

describe("sub_industry: taken by its name, as S&P and MSCI write it (expert review F2-4)", () => {
  const base = { direction: "PASS" as const, rationale: "No playbook fits at this price; nothing to buy here today." };
  it("matches any case and punctuation, and saves the list's own spelling", () => {
    for (const sent of ["semiconductors", "SEMICONDUCTORS", "Hotels, Resorts and Cruise Lines", "hotels resorts & cruise lines", "Health Care Equipment"]) {
      const v = validateThesisDecision({ ...base, sub_industry: sent }, { mode: "mint" });
      expect([sent, v.ok]).toEqual([sent, true]);
    }
    expect(validateThesisDecision({ ...base, sub_industry: "hotels resorts and cruise lines" }, { mode: "mint" }).decision?.sub_industry).toBe("Hotels, Resorts & Cruise Lines");
  });
  it("refuses a name not on the list with the closest names", () => {
    const v = validateThesisDecision({ ...base, sub_industry: "Semiconductor Equipment" }, { mode: "mint" });
    expect(v.ok).toBe(false);
    expect(v.errors[0]).toMatch(/^sub_industry: "Semiconductor Equipment" isn't a GICS sub-industry\. Closest by spelling, which may not be right: "Semiconductor Materials & Equipment"/);
  });
  it("a name GICS retired comes back with every name by sector, so the right one is in the refusal (the second read)", () => {
    for (const [sent, right] of [["Railroads", "Rail Transportation"], ["Trucking", "Cargo Ground Transportation"], ["Internet & Direct Marketing Retail", "Broadline Retail"], ["Department Stores", "Broadline Retail"]]) {
      const v = validateThesisDecision({ ...base, sub_industry: sent }, { mode: "mint" });
      expect(v.ok).toBe(false);
      expect(v.errors[0]).toContain(right);
      expect(v.errors[0]).toContain("\nIndustrials: ");
    }
  });
  it("a blank name is left out, as one not sent", () => {
    for (const sent of ["", " "]) {
      const v = validateThesisDecision({ ...base, sub_industry: sent }, { mode: "mint" });
      expect(v.ok).toBe(true);
      expect(v.decision).not.toHaveProperty("sub_industry");
    }
  });
  it("with the owner's pick set, a name not on the list comes back with theirs", () => {
    const v = validateThesisDecision({ ...base, sub_industry: "Railroads" }, { mode: "refresh", ownerSubIndustry: "Rail Transportation" });
    expect(v.ok).toBe(false);
    expect(v.errors).toEqual([expect.stringContaining('send "Rail Transportation" or leave it out')]);
  });
});
