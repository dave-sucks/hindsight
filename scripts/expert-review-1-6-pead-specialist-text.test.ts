/**
 * PEAD Specialist's edit (scripts/expert-review-1-6-pead-specialist-text.ts),
 * on production's rules of 2026-12-03:
 * - PEAD Specialist (cmnhxpjio000004jvox6kl6c7): an empty Triggers tab.
 * - Tech Leaders (cmwmilkk6000008l70nuo6iq8): its give-back, 20% off the high
 *   while up on the buy, Send to Agent.
 * - The account: its give-back, 6% off the high while up on the buy, Send to
 *   Agent.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { GIVE_BACK, cutText, giveBackHeld } from "./expert-review-1-6-pead-specialist-text";
import { buildPrincipalTrigger } from "@/lib/actions/thesis-edit";
import { resolveLadder } from "@/lib/agent/triggers/levels";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";

const TECH_LEADERS_GIVE_BACK = {
  id: "3ab2606b-1477-4b09-b923-fd82a6fe2bd9",
  action: "EXIT",
  source: "PRINCIPAL",
  fireMode: "ASK_NOW",
  predicate: {
    match: "all",
    conditions: [
      { is: "below", value: 20, watch: "move", variable: "peak" },
      { is: "above", value: 1, watch: "move", variable: "entry" },
    ],
  },
  rationale: "A leader's give-back: 20% off the high since we bought, while we are still up on the buy.",
} as unknown as Trigger;

const ACCOUNT_GIVE_BACK = {
  id: "1b4f9f6c-4aec-4634-8174-25e7c8d7a018",
  action: "EXIT",
  source: "PRINCIPAL",
  fireMode: "ASK_NOW",
  predicate: {
    match: "all",
    conditions: [
      { is: "below", value: 6, watch: "move", variable: "peak" },
      { is: "above", value: 1, watch: "move", variable: "entry" },
    ],
  },
  rationale: "Protects a gain: 6% off the high since we bought, while we are still up on the buy.",
} as unknown as Trigger;

const built = () => ({ ...buildPrincipalTrigger({ ...GIVE_BACK, defaultRationale: "", standing: true }), id: "pead-give-back" });

describe("1.6-7: PEAD Specialist's give-back", () => {
  it("is Tech Leaders' rule: the same condition, Send to Agent, never Auto", () => {
    const rule = built();
    expect(rule.fireMode).toBe("ASK_NOW");
    expect(rule.source).toBe("PRINCIPAL");
    expect(rule.predicate).toEqual(TECH_LEADERS_GIVE_BACK.predicate);
    expect(sentenceOf(rule)).toBe(sentenceOf(TECH_LEADERS_GIVE_BACK));
  });

  it("is added to an empty tab, and a second run finds it there", () => {
    expect(giveBackHeld([])).toBeNull();
    expect(giveBackHeld([built()])?.id).toBe("pead-give-back");
  });

  it("leaves a give-back the owner already set there, whatever its number", () => {
    expect(giveBackHeld([ACCOUNT_GIVE_BACK])?.id).toBe(ACCOUNT_GIVE_BACK.id);
  });

  it("replaces the account's 6% on PEAD Specialist's holdings", () => {
    const ladder = resolveLadder({ thesis: [], analyst: [built()], account: [ACCOUNT_GIVE_BACK], state: "HELD", direction: "LONG" });
    const giveBacks = ladder.filter((t) => t.action === "EXIT");
    expect(giveBacks.map((t) => t.id)).toEqual(["pead-give-back"]);
  });

  it("leaves the account's 6% on every other analyst's holdings", () => {
    const ladder = resolveLadder({ thesis: [], analyst: [], account: [ACCOUNT_GIVE_BACK], state: "HELD", direction: "LONG" });
    expect(ladder.filter((t) => t.action === "EXIT").map((t) => t.id)).toEqual([ACCOUNT_GIVE_BACK.id]);
  });
});

describe("1.6-8 and 1.7-11: the text", () => {
  it("cuts nothing on a second run", () => {
    const text = "You do not trade earnings lotteries. You don't hold into the next print. You don't chase day-of gap ups. You wait for confirmation, take the drift, and exit before the next cycle.";
    const once = cutText(text);
    expect(once.text).toBe("You do not trade earnings lotteries. You wait for confirmation and take the drift.");
    expect(once.made).toHaveLength(1);
    expect(cutText(once.text).made).toHaveLength(0);
  });
});
