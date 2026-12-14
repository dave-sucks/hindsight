/**
 * The trigger run's note check: when the model stops on its own without its
 * note on the stock, the runner asks for it once (FEIM, Dec 14: the run
 * proposed the buy, wrote its reason as its closing reply and stopped, so
 * the proposal waited with no reason and the run failed).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { noteReminder } from "@/lib/agent/work-list-check";

const refused = {
  toolResults: [
    {
      toolName: "place_trade",
      input: { size: "half", sell_if_below: 73.38 },
      output: { summary: "Trade blocked", data: { success: false, status: "FAILED", message: "Trade blocked: the sale is wider than the analyst's widest stop" } },
    },
  ],
};

describe("noteReminder", () => {
  it("asks once for the note when the model stopped on its own without it", () => {
    const m = noteReminder({ answered: false, ticker: "FEIM", steps: [{}, {}, {}], maxSteps: 15 });
    expect(m).toMatch(/no note on FEIM/);
    expect(m).toMatch(/write_note/);
    expect(m).not.toMatch(/\bcard\b/i);
  });

  it("asks nothing of a run that wrote its note", () => {
    expect(noteReminder({ answered: true, ticker: "FEIM", steps: [{}], maxSteps: 15 })).toBeNull();
  });

  it("asks nothing of a run the step cap stopped: it has no turn left", () => {
    expect(noteReminder({ answered: false, ticker: "FEIM", steps: Array.from({ length: 15 }, () => ({})), maxSteps: 15 })).toBeNull();
  });

  it("asks nothing of a run the repeat guard stopped", () => {
    expect(noteReminder({ answered: false, ticker: "FEIM", steps: [refused, refused, refused], maxSteps: 15 })).toBeNull();
  });
});
