/**
 * The question edit_triggers asks the owner in his chat when his "Agents can only tighten a stop or a Stop watching
 * line" keeps a move for him (lib/agent/owners-yes.ts): the stock, the trigger's sentence and what changes.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { askLine } from "./edit-triggers";

describe("the question, in words", () => {
  it("a removal names the trigger's sentence; an edit says what changes and what the trigger would read", () => {
    expect(askLine("EME", [{ op: "remove", text: "Removed: Stop watching if below $520" }])).toBe(`Take off EME's "Stop watching if below $520"?`);
    expect(askLine("ACN", [{ op: "remove", text: "Removed: Stop watching if below $240" }, { op: "remove", text: "Removed: Stop watching if down 8% from our entry" }])).toBe(
      `Take off ACN's "Stop watching if below $240" and "Stop watching if down 8% from our entry"?`,
    );
    expect(askLine("MU", [{ op: "edit", text: "Stop $150 → $140 (loosened)", saved: "Sell if below $140 · when it fires: Send to Agent — Under the base." }])).toBe(
      `MU: Stop $150 → $140 (loosened), to read "Sell if below $140"?`,
    );
  });
});
