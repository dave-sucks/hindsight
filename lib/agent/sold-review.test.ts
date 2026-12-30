/**
 * sold-review.test.ts — the one review a sold stock gets (DAV-240).
 *
 * SMMT, sold 2026-09-21 15:18:44Z: the rows that landed in the same second
 * (CLOSED, PROPOSAL_APPROVED) are the close's own bookkeeping, not an answer,
 * the trap a naive "any update since the close" check falls into.
 */
import { saleAnswered, soldByWords } from "./sold-review";
import { situationText } from "./situation-skills";

it("the answers are the just-sold skill's", () => {
  expect(situationText("SOLD_ONE_REVIEW", false)).toContain("watch it again with a buy");
  expect(situationText("SOLD_ONE_REVIEW", false)).toContain("or let it go.");
});

describe("what counts as a run's answer to a sale (saleAnswered)", () => {
  const closed = new Date("2026-09-21T15:18:44Z");
  const at = (ms: number) => new Date(closed.getTime() + ms);
  it("a note, review or status change written after the close", () => {
    expect(saleAnswered(closed, [{ timestamp: at(3_600_000), fieldChanges: { note: "Keep watching." }, run: { parameters: { runMode: "MORNING_PLAN" } } }])).toBe(true);
  });
  it("not the close's own bookkeeping in the same second", () => {
    expect(saleAnswered(closed, [{ timestamp: at(600), fieldChanges: {} }])).toBe(false);
  });
  it("not an Auto trade's write-up landing after the sale, nor a change saved with no note", () => {
    expect(saleAnswered(closed, [{ timestamp: at(90_000), fieldChanges: {}, run: { parameters: { autoTrade: true } } }])).toBe(false);
    expect(saleAnswered(closed, [{ timestamp: at(90_000), fieldChanges: { noNote: true } }])).toBe(false);
  });
  it("a real answer after the write-up still counts", () => {
    expect(
      saleAnswered(closed, [
        { timestamp: at(7_200_000), run: { parameters: { runMode: "MORNING_PLAN" } } },
        { timestamp: at(90_000), run: { parameters: { autoTrade: true } } },
      ]),
    ).toBe(true);
  });
  it("nothing written: no answer", () => {
    expect(saleAnswered(closed, [])).toBe(false);
  });
});

describe("who sold it", () => {
  it("says who or what sold it in plain words", () => {
    expect(soldByWords("MANUAL", "user")).toBe("you sold it");
    expect(soldByWords("STOP", "price_monitor")).toBe("its floor sold it");
    expect(soldByWords("STOP", "agent")).toBe("its floor sold it");
    expect(soldByWords("TARGET", "price_monitor")).toBe("a sale trigger took the profit");
    expect(soldByWords("MANUAL", "agent")).toBe("the analyst sold it");
    expect(soldByWords(null, null)).toBeNull();
  });
});
