/**
 * short-id.test.ts — a trigger named by the first characters of its id
 * (expert review F2-3), shown on the stock's row and taken by the one write path.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { applyTriggerOps } from "./ops";
import { resolveTriggerId, shortIdOf, shortIds } from "./short-id";
import type { Trigger } from "./types";
import type { ResolvedTrigger } from "./levels";
import { rowForModel, rowTriggerId } from "@/lib/agent/row-for-model";
import { withFullTriggerIds } from "@/lib/agent/tools/update-thesis";

// Two triggers on one stock whose ids share their first 4 characters, and one that doesn't.
const A = "7f3a1c00-1111-4aaa-8bbb-000000000001";
const B = "7f3a9d00-2222-4aaa-8bbb-000000000002";
const C = "c04e5b00-3333-4aaa-8bbb-000000000003";

const below200: Trigger = {
  id: A,
  predicate: { watch: "price", is: "below", variable: "sma200" },
  action: "REVIEW",
  rationale: "Below the 200-day: review the business.",
  source: "AGENT",
};
const everyMonth: Trigger = {
  id: B,
  predicate: { watch: "repeat", value: 30 },
  action: "REVIEW",
  rationale: "A month on: read the quarter again.",
  source: "AGENT",
};
const floor: Trigger = {
  id: C,
  predicate: { watch: "price", is: "below", value: 180 },
  action: "EXIT",
  rationale: "Under $180 the base is broken.",
  source: "AGENT",
};
const stored = [below200, everyMonth, floor];

const apply = (ops: Parameters<typeof applyTriggerOps>[0]["ops"]) =>
  applyTriggerOps({ stored, ops, direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 200, mintId: () => "new" });

describe("shortIds", () => {
  it("cuts each id to 4 characters, longer only where two on the stock start alike", () => {
    const short = shortIds([A, B, C]);
    expect(short.get(A)).toBe("7f3a1");
    expect(short.get(B)).toBe("7f3a9");
    expect(short.get(C)).toBe("c04e");
    expect(shortIdOf(C, [A, B, C])).toBe("c04e");
  });

  it("keeps an id shorter than 4 characters whole", () => {
    expect(shortIds(["ab", "abcdef"]).get("ab")).toBe("ab");
  });
});

describe("resolveTriggerId", () => {
  const ids = [A, B, C];
  it("takes the full id or a unique prefix of 4 characters or more, any case", () => {
    expect(resolveTriggerId(A, ids)).toBe(A);
    expect(resolveTriggerId("7f3a1", ids)).toBe(A);
    expect(resolveTriggerId("7F3A9", ids)).toBe(B);
    expect(resolveTriggerId("c04e", ids)).toBe(C);
  });

  it("returns a prefix that names two triggers, or is under 4 characters, as sent", () => {
    expect(resolveTriggerId("7f3a", ids)).toBe("7f3a");
    expect(resolveTriggerId("c04", ids)).toBe("c04");
  });
});

describe("applyTriggerOps takes the short id (the one write path)", () => {
  it("an edit by the short id lands on that trigger, not the one that starts alike", () => {
    const out = apply([{ op: "edit", id: "7f3a9", rationale: "Six weeks on: the next report is closer." }]);
    expect(out.results).toEqual([expect.objectContaining({ op: "edit", id: B, ok: true })]);
    expect(out.triggers.find((t) => t.id === B)?.rationale).toBe("Six weeks on: the next report is closer.");
    expect(out.triggers.find((t) => t.id === A)?.rationale).toBe(below200.rationale);
  });

  it("a removal by the short id takes off that trigger alone", () => {
    const out = apply([{ op: "remove", id: "7f3a1" }]);
    expect(out.results).toEqual([expect.objectContaining({ op: "remove", id: A, ok: true })]);
    expect(out.triggers.map((t) => t.id)).toEqual([B, C]);
  });

  it("a prefix both start with is refused, naming both and asking for the longer id", () => {
    const out = apply([{ op: "remove", id: "7f3a" }]);
    expect(out.results[0].ok).toBe(false);
    expect(out.results[0].reason).toBe(
      '7f3a starts 2 of this stock\'s triggers: 7f3a1 ("Review if below the 200-day average") and 7f3a9 ("Review every 30 days"). Send the longer id of the one you mean.',
    );
    expect(out.triggers).toHaveLength(3);
  });

  it("an id shown as 7f3a before a look-alike arrived is refused once it starts both, never applied to the new one", () => {
    // The morning's book showed the stock's one review as 7f3a.
    expect(shortIds([A, C]).get(A)).toBe("7f3a");
    const added = applyTriggerOps({ stored: [below200, floor], ops: [{ op: "add", trigger: { ...everyMonth, id: "" } }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 200, mintId: () => B });
    expect(added.triggers.map((t) => t.id)).toContain(B);
    const out = applyTriggerOps({ stored: added.triggers, ops: [{ op: "edit", id: "7f3a", rationale: "Moved." }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 200, mintId: () => "new" });
    expect(out.results[0].ok).toBe(false);
    expect(out.results[0].reason).toContain("7f3a starts 2 of this stock's triggers: 7f3a1");
    expect(out.results[0].reason).toContain("and 7f3a9");
    expect(out.triggers).toEqual(added.triggers);
  });

  it("the full id still works", () => {
    const out = apply([{ op: "remove", id: B }]);
    expect(out.results[0]).toEqual(expect.objectContaining({ id: B, ok: true }));
  });
});

describe("a stock's own trigger and an inherited rule that start alike", () => {
  const rule = { ...everyMonth, level: "ANALYST", lastFiredAt: "2026-12-01T15:00:00.000Z" } as ResolvedTrigger;
  const run = (id: string) =>
    applyTriggerOps({ stored: [below200, floor], inherited: [rule], ops: [{ op: "edit", id, rationale: "Moved." }], direction: "LONG", status: "HOLDING", actor: "AGENT", currentPrice: 200, mintId: () => "new" });

  it("the 4 characters both start with are refused with both named, the rule as inherited", () => {
    const out = run("7f3a");
    expect(out.results[0].ok).toBe(false);
    expect(out.results[0].reason).toContain('7f3a1 ("Review if below the 200-day average") and 7f3a9 ("Review every 30 days", inherited)');
  });

  it("the stock's own short id edits its own trigger; the rule's is the owner's", () => {
    expect(run("7f3a1").results[0]).toEqual(expect.objectContaining({ id: A, ok: true }));
    expect(run("7f3a9").results[0].reason).toContain("is the analyst's rule");
  });

  it("the row names each by the id that tells them apart", () => {
    const row = { ticker: "NVDA", status: "HOLDING", triggers: [{ id: A, says: "Review if below the 200-day average" }], inheritedTriggers: [{ id: B, says: "Review every 30 days", lastFiredAt: rule.lastFiredAt }] };
    const text = JSON.stringify(rowForModel(row));
    expect(text).toContain("[id 7f3a1]");
    expect(text).toContain("[id 7f3a9]");
  });

  it("the save takes the rule's short id for the fired trigger it answers", () => {
    expect(withFullTriggerIds({ trigger_id: "7f3a9" } as Parameters<typeof withFullTriggerIds>[0], {}, [A, C, B]).args.trigger_id).toBe(B);
  });
});

describe("the save reads a short id as the stock's full id", () => {
  it("edits, removals, their reasons and the fired trigger all name the full id", () => {
    const { args, extra } = withFullTriggerIds(
      { edit_triggers: [{ id: "7f3a9", rationale: "Six weeks on." }], remove_trigger_ids: ["7f3a1"], playbook_off_ids: ["c04e"], trigger_id: "c04e" } as Parameters<typeof withFullTriggerIds>[0],
      { removeReasons: { "7f3a1": "The 200-day review is the floor's job now." } },
      stored.map((t) => t.id),
    );
    expect(args.edit_triggers?.[0].id).toBe(B);
    expect(args.remove_trigger_ids).toEqual([A]);
    expect(args.playbook_off_ids).toEqual([C]);
    expect(args.trigger_id).toBe(C);
    expect(extra.removeReasons).toEqual({ [A]: "The 200-day review is the floor's job now." });
  });
});

describe("the stock's row shows the short id", () => {
  it("each trigger ends in its short id, never the 36-character one", () => {
    const row = { ticker: "NVDA", status: "HOLDING", triggers: stored.map((t) => ({ id: t.id, says: t.rationale })) };
    const text = JSON.stringify(rowForModel(row));
    expect(text).toContain("[id 7f3a1]");
    expect(text).toContain("[id 7f3a9]");
    expect(text).toContain("[id c04e]");
    expect(text).not.toContain(A);
    expect(rowTriggerId(row, B)).toBe("7f3a9");
    expect(rowTriggerId(null, B)).toBe(B);
  });
});
