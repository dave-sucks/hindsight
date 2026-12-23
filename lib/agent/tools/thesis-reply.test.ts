/**
 * Expert review 4.3: what the note and status tools answer.
 * - 4.3-1: the agent's copy has no stock card (the chat's screen draws it).
 * - 4.3-2: a note's answer says what was saved. NVDA, Dec 4: a note with verdict WEAKER came back "no changes".
 * - 4.3-6: setting an event date names each line that counts from it, with its first day, and the playbook's
 *   lines the stock lacks. BBIO, Nov 25: the FDA date moved to Feb 4, 2027.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { withoutCard } from "@/lib/agent/tools/thesis-reply";
import { noteSavedLine } from "@/lib/agent/tools/update-thesis";
import { eventDateLines } from "@/lib/agent/tools/set-catalyst-date";
import type { ToolResult } from "@/lib/agent/tool-result";
import type { Trigger } from "@/lib/agent/triggers/types";

describe("the agent's copy of a save's answer has no card (4.3-1)", () => {
  it("drops the card and keeps the rest, the triggers against the price included", () => {
    const result = {
      ok: true,
      ui: "thesis-card",
      summary: "Note saved on NVDA.",
      data: { ok: true, thesis_id: "t1", card: { ticker: "NVDA", triggers: ["Review every 7 days"] }, now: ["NVDA now, $180.00:", "Sell if below $148: $148.00, 17.8% under the price."] },
      sources: [],
    } as unknown as ToolResult<unknown>;
    const read = withoutCard(result) as { data: Record<string, unknown> };
    expect(read.data).not.toHaveProperty("card");
    expect(read.data.now).toEqual(["NVDA now, $180.00:", "Sell if below $148: $148.00, 17.8% under the price."]);
  });
  it("leaves a refusal as it is", () => {
    const refused = { ok: false, error: "terminal_status" } as unknown as ToolResult<unknown>;
    expect(withoutCard(refused)).toBe(refused);
  });
});

describe("a note's answer says what was saved (4.3-2)", () => {
  it("NVDA, Dec 4: the verdict, the conviction kept and the outlook moved", () => {
    expect(noteSavedLine({ ticker: "NVDA", verdict: "WEAKER", conviction: { from: "MEDIUM", to: "MEDIUM" }, outlook: { from: "BULLISH", to: "NEUTRAL" } })).toBe(
      "Note saved on NVDA: verdict WEAKER; conviction stays medium; outlook bullish to neutral.",
    );
  });
  it("the two outer steps of the outlook read as words", () => {
    expect(noteSavedLine({ ticker: "MU", verdict: "WEAKER", conviction: {}, outlook: { from: "BEARISH", to: "VERY_BEARISH" } })).toBe("Note saved on MU: verdict WEAKER; outlook bearish to very bearish.");
  });
  it("a note with no verdict and nothing moved says it was saved", () => {
    expect(noteSavedLine({ ticker: "MU", conviction: { from: "HIGH", to: "HIGH" }, outlook: { from: "BULLISH", to: "BULLISH" } })).toBe("Note saved on MU.");
  });
});

describe("setting an event date says what counts from it (4.3-6)", () => {
  const t = (id: string, action: string, predicate: unknown): Trigger => ({ id, action, fireMode: "NEXT_MORNING", predicate, rationale: "r" }) as unknown as Trigger;
  const now = new Date("2026-11-25T15:00:00Z");
  const event = new Date("2027-02-04T00:00:00Z");

  it("BBIO: the review the day after the decision falls on Feb 5, and a playbook line the stock lacks is named", () => {
    const lines = eventDateLines({
      ticker: "BBIO",
      triggers: [t("after", "REVIEW", { watch: "from_date", is: "after", value: 1, variable: "event" }), t("clock", "REVIEW", { watch: "repeat", value: 30 })],
      event,
      now,
      missing: [{ ref: "W1", sentence: "Buy if above $40 and within 70 days before the event date", fires: "can first fire Nov 26, 2026" }],
    });
    expect(lines[0]).toMatch(/^Review 1 day after the event date: fires Feb 5, 2027\.$/);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("Not on BBIO, from its playbook: Buy if above $40 and within 70 days before the event date (can first fire Nov 26, 2026 if put on) [W1].");
  });
  it("a stock whose lines don't use the date is told so", () => {
    expect(eventDateLines({ ticker: "MP", triggers: [t("clock", "REVIEW", { watch: "repeat", value: 30 })], event, now, missing: [] })).toEqual([
      "None of MP's lines counts from the event date.",
    ]);
  });
});
