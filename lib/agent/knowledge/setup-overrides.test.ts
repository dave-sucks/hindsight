/**
 * setup-overrides.test.ts — the playbook's numbers as settings (DAV-273).
 * A changed number changes what the sale is held to; an empty map is the
 * catalog as written; malformed rows are dropped. The chase limit, the
 * partial, the time limit and the beat-and-fade switch are templates now.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { applySetupOverride, parseSetupOverrides, setupNumbers } from "./setup-overrides";
import { ratedNow } from "@/lib/replay/rated";
import { getSetup, setupsForAnalyst } from "./setups";
import { validateThesisDecision } from "@/lib/agent/thesis-research/decision";

describe("applySetupOverride", () => {
  it("an empty map is the catalog as written", () => {
    const pead = getSetup("PEAD")!;
    expect(getSetup("PEAD", {})).toEqual(pead);
    expect(setupNumbers(pead)).toEqual({ minAtr: 1 });
  });
  it("a number a template now carries is not an override", () => {
    expect(parseSetupOverrides({ PEAD: { partialAtR: 3 }, COMPOUNDER_ACCUMULATION: { minAtr: 2 } })).toEqual({ COMPOUNDER_ACCUMULATION: { minAtr: 2 } });
  });
  it("the Writer's watch line is held to no % cap: how wide a stop goes is the analyst's widest stop", () => {
    const decision = {
      direction: "LONG" as const, horizon: "TRADE" as const, setup_id: "PEAD" as const,
      rationale: "A drift trade with a 10% stop under the gap-day low.",
      triggers: [
        { predicate: { watch: "price", is: "above", value: 100 }, action: "ENTER", rationale: "The buy at $100." },
        { predicate: { watch: "price", is: "below", value: 90, settings: { close: true } }, action: "STOP_WATCHING", rationale: "under the gap-day low $90.10, 1.8 ATR" },
        { predicate: { watch: "price", is: "above", value: 125 }, action: "REVIEW", rationale: "prior high $125, 2.5R" },
      ] as never,
      core_belief: "Drift to $125 in 30 days on the guide raise.", key_assumptions: ["a", "b"], invalidation_conditions: ["c", "d"],
      scoring: { trendStrength: { score: 2, note: "x" }, relativeStrength: { score: 2, note: "x" }, entryQuality: { score: 2, note: "x" }, catalystFreshness: { score: 2, note: "x" } },
      conviction: "MEDIUM" as const, conviction_rationale: "Honest middle; the guide raise is real and the stop is under structure.",
    };
    const asWritten = validateThesisDecision(ratedNow(decision), { mode: "mint" });
    expect(asWritten.errors).toEqual([]);
  });
  it("an old stored % cap is dropped on read (expert review 1.12-6); a malformed row is dropped, the rest kept", () => {
    expect(parseSetupOverrides({ PEAD: { stopMaxPct: 12, minAtr: 2 } })).toEqual({ PEAD: { minAtr: 2 } });
    expect(getSetup("PEAD", { PEAD: { stopMaxPct: 12 } } as never)!.triggers).toEqual(getSetup("PEAD")!.triggers);
    expect(parseSetupOverrides({ PEAD: { minAtr: 2 }, MA_PULLBACK: { minAtr: "lots" } })).toEqual({ PEAD: { minAtr: 2 } });
    expect(parseSetupOverrides(null)).toEqual({});
  });
});
