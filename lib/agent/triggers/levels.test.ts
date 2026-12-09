jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { shapeName } from "@/lib/agent/triggers/condition/__fixtures__/shape-name";
import type { Condition } from "@/lib/agent/triggers/condition";
import {
  resolveLadder,
  LEVEL_PRECEDENCE,
  splitFiresByLevel,
  isReviewClock,
} from "./levels";
import { resolveThesisLadder } from "./load-levels";
import { triggerSlot } from "./condition/slot";
import type { Trigger } from "./types";

/** Minimal rung builder — only the fields the resolver reads. */
function rung(over: Partial<Trigger> & Pick<Trigger, "predicate" | "action">): Trigger {
  return {
    id: over.id ?? `id-${Math.random().toString(36).slice(2)}`,
    rationale: over.rationale ?? "because",
    ...over,
  } as Trigger;
}

const trail = (pct: number, id?: string) =>
  rung({ id, predicate: { watch: "move", is: "below", value: pct, variable: "peak" }, action: "EXIT" });

const gainReview = (pct: number, id?: string) =>
  rung({
    id,
    predicate: { watch: "move", is: "above", value: pct, variable: "entry" },
    action: "REVIEW",
  });

describe("resolveLadder — precedence", () => {
  it("thesis beats analyst beats account in the same bucket", () => {
    const resolved = resolveLadder({
      thesis: [trail(5)],
      analyst: [trail(6)],
      account: [trail(7)],
    });

    expect(resolved).toHaveLength(1);
    expect(resolved[0].level).toBe("THESIS");
    expect((resolved[0].predicate as Condition).value).toBe(5);
  });

  it("a stock's stack of one kind all stays, and overrides the analyst's rule of that kind (Dec 9: triggers stack)", () => {
    const resolved = resolveLadder({
      thesis: [gainReview(20, "a"), gainReview(40, "b")],
      analyst: [gainReview(30, "c")],
    });
    expect(resolved.map((t) => [t.id, t.level])).toEqual([["a", "THESIS"], ["b", "THESIS"]]);
    expect(resolved[0].overrides?.level).toBe("ANALYST");
  });

  it("falls through one level at a time as each is removed", () => {
    const levels = [
      { input: { thesis: [trail(5)], analyst: [trail(6)], account: [trail(7)] }, level: "THESIS", pct: 5 },
      { input: { thesis: [], analyst: [trail(6)], account: [trail(7)] }, level: "ANALYST", pct: 6 },
      { input: { thesis: [], analyst: [], account: [trail(7)] }, level: "ACCOUNT", pct: 7 },
    ];

    for (const { input, level, pct } of levels) {
      const [only] = resolveLadder(input);
      expect(only.level).toBe(level);
      expect((only.predicate as Condition).value).toBe(pct);
    }
  });

  it("deleting the thesis rung reveals the inherited rung underneath (the only 'revert')", () => {
    const withOverride = resolveLadder({ thesis: [trail(5)], account: [trail(7)] });
    expect(withOverride[0].level).toBe("THESIS");
    expect(withOverride[0].inherited).toBe(false);

    const afterDelete = resolveLadder({ thesis: [], account: [trail(7)] });
    expect(afterDelete[0].level).toBe("ACCOUNT");
    expect(afterDelete[0].inherited).toBe(true);
    expect((afterDelete[0].predicate as Condition).value).toBe(7);
  });

  it("different buckets coexist — an override does not suppress unrelated rungs", () => {
    const resolved = resolveLadder({
      thesis: [trail(5)],
      account: [trail(7), gainReview(10)],
    });

    expect(resolved).toHaveLength(2);
    expect(resolved.find((t) => t.action === "EXIT")!.level).toBe("THESIS");
    expect(resolved.find((t) => t.action === "REVIEW")!.level).toBe("ACCOUNT");
  });

  it("distinguishes move-from-entry gain from DOWN (they are separate buckets)", () => {
    const up = gainReview(10);
    const down = rung({
      predicate: { watch: "move", is: "below", value: 12, variable: "entry" },
      action: "REVIEW",
    });
    const resolved = resolveLadder({ thesis: [up], account: [down] });

    expect(resolved).toHaveLength(2);
    expect(triggerSlot(up)).not.toBe(triggerSlot(down));
  });

  it("keeps every rung of one level in a bucket, the tightest stop first (they stack)", () => {
    const resolved = resolveLadder({ thesis: [trail(9), trail(5)] });
    expect(resolved.map((t) => (t.predicate as Condition).value)).toEqual([5, 9]);
  });

  it("returns most-specific level first", () => {
    const resolved = resolveLadder({
      thesis: [trail(5)],
      account: [gainReview(10)],
    });
    expect(resolved.map((t) => t.level)).toEqual(["THESIS", "ACCOUNT"]);
  });

  it("LEVEL_PRECEDENCE is the documented order", () => {
    expect([...LEVEL_PRECEDENCE]).toEqual([
      "THESIS",
      "ANALYST",
      "ACCOUNT",
    ]);
  });
});

describe("resolveLadder — fire state", () => {
  it("overlays per-thesis fire state onto inherited rungs", () => {
    const fired = "2026-08-01T14:30:00.000Z";
    const [only] = resolveLadder({
      thesis: [],
      account: [trail(7, "acct-trail")],
      triggerState: { "acct-trail": fired },
    });

    expect(only.level).toBe("ACCOUNT");
    expect(only.lastFiredAt).toBe(fired);
  });

  it("leaves thesis-level fire state inline and ignores the map for it", () => {
    const inline = "2026-07-29T11:50:00.000Z";
    const [only] = resolveLadder({
      thesis: [{ ...trail(5, "thesis-trail"), lastFiredAt: inline }],
      triggerState: { "thesis-trail": "2026-01-01T00:00:00.000Z" },
    });

    expect(only.level).toBe("THESIS");
    expect(only.lastFiredAt).toBe(inline);
  });

  it("an inherited rung with no fire-state entry has never fired", () => {
    const [only] = resolveLadder({
      thesis: [],
      account: [trail(7, "acct-trail")],
      triggerState: {},
    });
    expect(only.lastFiredAt).toBeUndefined();
  });

  it("normalizes a null fire-state entry to undefined", () => {
    const [only] = resolveLadder({
      thesis: [],
      account: [trail(7, "acct-trail")],
      triggerState: { "acct-trail": null },
    });
    expect(only.lastFiredAt).toBeUndefined();
  });

  it("does not carry a shared rung's inline lastFiredAt across theses", () => {
    // The trap this guards: an analyst rung is ONE row shared by every
    // thesis under that analyst. If the resolver read its inline
    // lastFiredAt, one thesis firing would put every other thesis's copy
    // into cooldown.
    const shared = { ...trail(6, "analyst-trail"), lastFiredAt: "2026-08-01T00:00:00.000Z" };
    const [only] = resolveLadder({ thesis: [], analyst: [shared], triggerState: {} });
    expect(only.lastFiredAt).toBeUndefined();
  });
});

describe("resolveLadder — purity", () => {
  it("never mutates its inputs", () => {
    const thesis = [trail(5, "t1")];
    const account = [trail(7, "a1")];
    const snapshot = JSON.stringify({ thesis, account });

    resolveLadder({ thesis, account, triggerState: { a1: "2026-08-01T00:00:00.000Z" } });

    expect(JSON.stringify({ thesis, account })).toBe(snapshot);
  });

  it("handles a fully empty cascade", () => {
    expect(resolveLadder({ thesis: [] })).toEqual([]);
  });
});

describe("resolveLadder — viewLevel", () => {
  it("marks a level's OWN rungs as owned when viewed from that level", () => {
    // The bug this pins: /settings/triggers rendered the account's own
    // rules dashed + read-only, because `inherited` was hardcoded to
    // `level !== "THESIS"`. The page could not edit the thing it exists
    // to edit.
    const resolved = resolveLadder({
      thesis: [],
      account: [trail(6, "acct")],
      viewLevel: "ACCOUNT",
    });
    expect(resolved.find((t) => t.id === "acct")!.inherited).toBe(false);
  });

  it("treats the account as inherited when viewed from the analyst", () => {
    const resolved = resolveLadder({
      thesis: [],
      analyst: [trail(5, "an")],
      account: [gainReview(15, "acct")],
      viewLevel: "ANALYST",
    });
    expect(resolved.find((t) => t.id === "an")!.inherited).toBe(false);
    expect(resolved.find((t) => t.id === "acct")!.inherited).toBe(true);
  });

  it("defaults to THESIS so the sheet is unchanged", () => {
    const resolved = resolveLadder({
      thesis: [trail(4, "own")],
      account: [gainReview(15, "acct")],
    });
    expect(resolved.find((t) => t.id === "own")!.inherited).toBe(false);
    expect(resolved.find((t) => t.id === "acct")!.inherited).toBe(true);
  });
});

describe("resolveLadder — override annotation", () => {
  it("tells a winning rung what it displaced", () => {
    const [only] = resolveLadder({
      thesis: [gainReview(20)],
      account: [gainReview(10)],
    });
    expect(only.level).toBe("THESIS");
    expect(only.overrides?.level).toBe("ACCOUNT");
    expect((only.overrides?.predicate as Condition).value).toBe(10);
  });

  it("names the NEAREST level below, not the bottom of the chain", () => {
    const [only] = resolveLadder({
      thesis: [trail(4)],
      analyst: [trail(5)],
      account: [trail(6)],
    });
    expect(only.overrides?.level).toBe("ANALYST");
    expect((only.overrides?.predicate as Condition).value).toBe(5);
  });

  it("leaves `overrides` absent when nothing was displaced", () => {
    const [only] = resolveLadder({ thesis: [trail(4)] });
    expect(only.overrides).toBeUndefined();
  });

  it("annotates an inherited winner too", () => {
    const [only] = resolveLadder({
      thesis: [],
      analyst: [trail(6)],
      account: [trail(8)],
    });
    expect(only.level).toBe("ANALYST");
    expect(only.inherited).toBe(true);
    expect(only.overrides?.level).toBe("ACCOUNT");
  });
});

describe("analyst sell rules reach its held stocks (2026-09-14)", () => {
  const compounder: Trigger[] = [
    { id: "c25", predicate: { watch: "move", is: "below", value: 25, variable: "peak" }, action: "EXIT", rationale: "catastrophe line" },
  ];
  const sources = { analyst: compounder, account: [] };

  it("a held compounder inherits its analyst's 25% sale", () => {
    const sell = resolveThesisLadder({ triggers: [], status: "HOLDING" }, sources)
      .filter((t) => t.action === "EXIT")
      .map((t) => t.id);
    expect(sell).toEqual(["c25"]);
  });

  it("the stock's own rule still beats the analyst's", () => {
    const own: Trigger[] = [{ id: "own8", predicate: { watch: "move", is: "below", value: 8, variable: "peak" }, action: "EXIT", rationale: "pinned" }];
    const sell = resolveThesisLadder({ triggers: own, status: "HOLDING" }, sources)
      .filter((t) => t.action === "EXIT")
      .map((t) => t.id);
    expect(sell).toEqual(["own8"]);
  });
});

describe("splitFiresByLevel", () => {
  it("files thesis rungs inline and inherited rungs into triggerState", () => {
    const resolved = resolveLadder({
      thesis: [trail(4, "own")],
      analyst: [gainReview(15, "acct")],
      account: [gainReview(10, "acct-masked")],
    });
    const split = splitFiresByLevel(resolved);
    expect(split.firedTriggerIds).toEqual(["own"]);
    expect(split.firedInheritedTriggerIds).toEqual(["acct"]);
  });

  it("handles an all-inherited and an all-owned batch", () => {
    const inheritedOnly = resolveLadder({ thesis: [], account: [trail(8, "d")] });
    expect(splitFiresByLevel(inheritedOnly).firedTriggerIds).toEqual([]);

    const ownedOnly = resolveLadder({ thesis: [trail(8, "t")] });
    expect(splitFiresByLevel(ownedOnly).firedInheritedTriggerIds).toEqual([]);
  });

  it("returns empty arrays for an empty batch", () => {
    expect(splitFiresByLevel([])).toEqual({
      firedTriggerIds: [],
      firedInheritedTriggerIds: [],
    });
  });
});

describe("resolveLadder — WATCHING cadence opt-in (W1, DAV-216)", () => {
  const cadence = (days: number, id?: string) =>
    rung({ id, predicate: { watch: "repeat", value: days }, action: "REVIEW" });

  it("drops inherited review clock on a WATCHING thesis (all levels)", () => {
    const resolved = resolveLadder({
      thesis: [],
      analyst: [cadence(1, "analyst-cadence")],
      account: [cadence(7, "account-cadence")],
      state: "WATCHING",
    });
    expect(resolved.filter((t) => shapeName(t.predicate) === "repeat")).toEqual([]);
  });

  it("keeps a thesis-level cadence on WATCHING — the opt-in survives, unannotated", () => {
    const resolved = resolveLadder({
      thesis: [cadence(30, "own-cadence")],
      account: [cadence(7, "account-cadence")],
      state: "WATCHING",
    });
    const kept = resolved.filter((t) => shapeName(t.predicate) === "repeat");
    expect(kept).toHaveLength(1);
    expect(kept[0].id).toBe("own-cadence");
    expect(kept[0].level).toBe("THESIS");
    // The account rung was gated out before the claim loop, so the opt-in
    // is not annotated as "overriding" a rule that doesn't apply here.
    expect(kept[0].overrides).toBeUndefined();
  });

  it("HELD keeps inheriting the account cadence — positions never drop off the clock", () => {
    const resolved = resolveLadder({
      thesis: [],
      account: [cadence(7, "account-cadence")],
      state: "HELD",
    });
    const kept = resolved.filter((t) => shapeName(t.predicate) === "repeat");
    expect(kept).toHaveLength(1);
    expect(kept[0].level).toBe("ACCOUNT");
  });

  it("PROMOTED keeps inheriting — a decide-today must not go quiet", () => {
    const resolved = resolveLadder({
      thesis: [],
      account: [cadence(7, "account-cadence")],
      state: "PROMOTED",
    });
    expect(
      resolved.filter((t) => shapeName(t.predicate) === "repeat"),
    ).toHaveLength(1);
  });

  it("state omitted (settings surfaces) renders account cadence normally", () => {
    const resolved = resolveLadder({
      thesis: [],
      account: [cadence(7, "account-cadence")],
      viewLevel: "ACCOUNT",
    });
    expect(
      resolved.filter((t) => shapeName(t.predicate) === "repeat"),
    ).toHaveLength(1);
  });

});

describe("resolveLadder — position actions never reach an un-held thesis (2026-09-03)", () => {
  // The account's standing "±7% in a day — scale in" rules are move from a close
  // with action ADD. The predicate gate let them onto WATCHING rows and the
  // 5-minute cron spawned tactical runs to add to positions that did not
  // exist (HPE, RARE, PLTR, NOW on 2026-09-03).
  const scaleIn = rung({
    id: "acct-scale-in",
    predicate: { watch: "move", is: "above", value: 7, variable: "prev_close" },
    action: "ADD",
  });
  const trim = rung({
    id: "acct-trim",
    predicate: { watch: "price", is: "above", value: 200 },
    action: "TRIM",
  });
  const floor = rung({
    id: "acct-floor",
    predicate: { watch: "price", is: "below", value: 100 },
    action: "EXIT",
  });

  it("drops ADD / TRIM / a sale on WATCHING and PROMOTED at every level", () => {
    for (const state of ["WATCHING", "PROMOTED"] as const) {
      const ids = resolveLadder({
        thesis: [trim],
        account: [scaleIn, floor],
        state,
      }).map((t) => t.id);
      expect(ids).not.toContain("acct-scale-in");
      expect(ids).not.toContain("acct-trim");
      // A sale too: there is nothing to sell. A watch ends on its own Stop watching line.
      expect(ids).not.toContain("acct-floor");
    }
  });

  it("keeps them on HELD — scaling in is what a held ladder is for", () => {
    const ids = resolveLadder({
      thesis: [trim],
      account: [scaleIn, floor],
      state: "HELD",
    }).map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(["acct-scale-in", "acct-trim", "acct-floor"]));
  });

  it("no state (settings pages) renders everything", () => {
    expect(resolveLadder({ thesis: [], account: [scaleIn, trim, floor] })).toHaveLength(3);
  });
});

describe("a Stop watching rule from the analyst or the account", () => {
  const stopRule = rung({ id: "analyst-stop", action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: 50, settings: { close: true } } as never });
  it("a watch inherits it", () => {
    const resolved = resolveLadder({ thesis: [], analyst: [stopRule], state: "WATCHING" });
    expect(resolved.map((t) => [t.id, t.level, t.inherited])).toEqual([["analyst-stop", "ANALYST", true]]);
  });

  it("a holding never does: there is no watch to end", () => {
    expect(resolveLadder({ thesis: [], analyst: [stopRule], account: [{ ...stopRule, id: "account-stop" }], state: "HELD" })).toEqual([]);
  });
});

describe("the review clock is a repeat whose action is Review (isReviewClock)", () => {
  const every = (id: string, action: string, days: number) => rung({ id, action: action as never, predicate: { watch: "repeat", value: days } as never });
  it("a watch drops an inherited review clock (opt-in) but keeps an inherited \"Stop watching every 90 days\": it is not the clock", () => {
    const resolved = resolveLadder({ thesis: [], analyst: [every("a-review", "REVIEW", 30), every("a-stop", "STOP_WATCHING", 90)], state: "WATCHING" });
    expect(resolved.map((t) => [t.id, t.action])).toEqual([["a-stop", "STOP_WATCHING"]]);
  });

  it("a holding with \"Sell every 30 days\" and \"Review every 14 days\" keeps both, the sale a sale", () => {
    const resolved = resolveLadder({ thesis: [every("sell30", "EXIT", 30), every("review14", "REVIEW", 14)], state: "HELD" });
    expect(resolved.map((t) => [t.id, t.action])).toEqual([["sell30", "EXIT"], ["review14", "REVIEW"]]);
    expect(resolved.filter(isReviewClock).map((t) => t.id)).toEqual(["review14"]);
  });
});
