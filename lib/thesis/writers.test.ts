/**
 * Who wrote an Activity line, one place for every surface (lib/thesis/writers.ts):
 * the agents' read and the Activity tab name the same writer.
 */
import { writerOf, writerOnScreen } from "./writers";
import { reviewTitle, titleSegments, type TimelineUpdate } from "@/components/agent/sheets/thesis-timeline-utils";

const line = (over: Partial<TimelineUpdate>): TimelineUpdate => ({
  id: "u1", timestamp: "2026-12-03T15:30:00Z", type: "REVIEWED", summary: "", rationale: "A note.", fieldChanges: null, priceAtTime: null,
  positionAtTime: null, triggerId: null, signalIds: [], runId: "run-1", tradeId: null, ...over,
});

describe("who wrote an Activity line", () => {
  it("names each writer the same way for the agents and the screen", () => {
    expect(writerOf(line({ runMode: "PORTFOLIO_MANAGER" }))).toBe("the Portfolio Manager");
    expect(writerOf(line({ runMode: "MORNING_PLAN" }))).toBe("its analyst");
    expect(writerOf(line({ runMode: "THESIS_WRITER" }))).toBe("the Writer");
    expect(writerOf(line({ type: "SHARED_NOTE", runId: null, fieldChanges: { sharedNote: { from: null, to: { author: "MARKET_REVIEWER" } } } }))).toBe("the Market Reviewer");
    expect(writerOf(line({ type: "SHARED_NOTE", runId: null, fieldChanges: { sharedNote: { from: null, to: { author: "OWNER" } } } }))).toBe("you");
    expect(writerOf(line({ type: "NOTE", runId: null }))).toBe("you");
    // The app's own line, and a run of a kind with no name, say no writer.
    expect(writerOf(line({ type: "TRIGGER_FIRED", runId: null }))).toBeNull();
    expect(writerOf(line({ runMode: "SOMETHING_ELSE" }))).toBeNull();
  });

  it("names an analyst's run by the analyst on the screen, when the line carries the name", () => {
    expect(writerOnScreen(line({ runMode: "INTRADAY_TACTICAL", runAnalyst: "Tech Leaders" }))).toBe("Tech Leaders");
    expect(writerOnScreen(line({ runMode: "INTRADAY_TACTICAL" }))).toBe("its analyst");
    expect(writerOnScreen(line({ runMode: "PORTFOLIO_MANAGER", runAnalyst: null }))).toBe("the Portfolio Manager");
  });

  it("titles the Portfolio Manager's note as its review, and the Market Reviewer's news as its", () => {
    expect(reviewTitle(line({ runMode: "PORTFOLIO_MANAGER" }))).toEqual({ primary: "Reviewed", secondary: "by the Portfolio Manager" });
    const news = line({ type: "SHARED_NOTE", runId: null, fieldChanges: { sharedNote: { from: null, to: { author: "MARKET_REVIEWER", impact: "high", effect: "weaker" } } } });
    expect(titleSegments(news)).toEqual({ primary: "News", secondary: "by the Market Reviewer" });
  });
});
