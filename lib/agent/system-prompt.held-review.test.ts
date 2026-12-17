/**
 * system-prompt.held-review.test.ts — the BUILT daily prompt tells a review
 * how to answer a fired trigger, and tells a held stock's review to go down
 * its invalidation conditions (DAV-323, DAV-326).
 *
 * Two real failures behind it:
 *
 *   1. #720 wrote the new review sentence into `system-prompt-template.ts`,
 *      which is the PREVIEW shown on the workflow page. The prompt a run
 *      actually receives is built by `dailyRunRequest`, and it
 *      still said "update_thesis with the substantive change you decide."
 *      The run was never told. So this test reads the built prompt. (The
 *      preview and its template were deleted with the workflow page.)
 *
 *   2. The conditions were always on the row — `get_stocks` returns a
 *      work-list row in full — but nothing told the run to walk them. Live
 *      account, morning runs, 21 days to 2026-09-27: CEG's answers name
 *      them 5 times in 5; MU's once in 6; NVDA's never.
 */
import { morningRunSent } from "@/lib/agent/__fixtures__/morning-run-sent";
import type { RunInput } from "./run-input";
import { situationText } from "./situation-skills";
import { replayTool, thesisRow, positionRow, thesisUpdateRow } from "@/lib/replay";
// The work list's read, at a row's depth, as the morning run's up-front call asks it (BOOK_READ).
import { BOOK_READ } from "@/lib/agent/engine/agents/morning-run";
import { thesesIn } from "@/lib/agent/stock-table";

const runInput = () =>
  ({
    portfolio: {
      cash: 31000, buyingPower: 62000, portfolioValue: 100000, positions: [],
      exposure: { long: 0, short: 0, net: 0, utilizationPct: 0 },
    },
    watchlist: [], activeTheses: [],
    triggersFiredSinceLastRun: [], triggersMatchingNow: [],
    earnings: { reportingSoon: [], justReported: [] },
    filings: { recent: [] },
  }) as unknown as RunInput;

const built = () =>
  morningRunSent(
    { name: "Secular Compounder", tradeSize: 14000, maxOpenPositions: 6 },
    runInput(),
  );

/** The walk's one line, step 2, from a prompt. */
const walkLine = (prompt: string) =>
  prompt.split("\n").find((l) => l.trimStart().startsWith("1. **Your work list.**")) ?? "";
const review = situationText("REVIEW_DUE", true);

describe("answering a review: its skill, which the read carries with the stock", () => {
  it("asks what changed since the last note, and for the verdict", () => {
    expect(review).toContain("2. What happened to the company: news, filings, estimates?");
    expect(review).toContain("Done: one note, what changed and the verdict; no change is an answer.");
  });

  it("says what to do when a price review brings the same answer again (expert review 3.4-4)", () => {
    expect(review).toContain("A price Review that gives the same answer twice: move it to the price that would change your answer, or take it off.");
  });

  it("threatens no refusal — none exists", () => {
    expect(review).not.toMatch(/does not answer a fire|will refuse|is refused/i);
  });

  it("tells a held stock's review to go down its KPIs", () => {
    expect(review).toContain("3. Does the case hold, KPI by KPI?");
    expect(review).toContain("A KPI broke, a failure sign of its playbook happened, or its time limit came with the stock not working: propose the playbook's planned sale; hold only on new evidence.");
  });

  it("the built prompt sends the run to each situation's text", () => {
    expect(walkLine(built())).toContain("each situation's text says what to find out and what can follow");
  });
});

describe("get_stocks — a held stock on the work list carries the list the prompt names", () => {
  it("CEG's conditions are on the row the run reads", async () => {
    const conditions = [
      "A hyperscaler restructures or walks from a signed PPA",
      "The Crane restart slips beyond 2028",
      "Two consecutive guidance cuts tied to Calpine integration",
      "The nuclear production tax credit is repealed",
    ];
    const rung = {
      id: "cf39ff35-5a15-43d4-a0f1-911cb5fd519b",
      predicate: { watch: "price", is: "below", variable: "sma200" },
      action: "REVIEW",
      rationale: "Below the 200-day — review",
    };
    const { result, crashed } = await replayTool("get-stocks", "getStocks", {
      seed: {
        thesis: [
          thesisRow({
            id: "t_ceg",
            ticker: "CEG",
            status: "HOLDING",
            horizon: "COMPOUNDER",
            entryPrice: 300,
            targetPrice: 420,
            stopLoss: 220,
            kpis: conditions,
            // A working floor under the price, so the fired review leads (a holding with none is a floor to fix, expert review 3.5-1).
            triggers: [rung, { id: "ceg-floor", predicate: { watch: "price", is: "below", value: 250 }, action: "EXIT", rationale: "floor" }],
          }),
        ],
        position: [positionRow({ id: "pos_ceg", symbol: "CEG", avgCost: 300, quantity: 20 })],
        thesisUpdate: [
          thesisUpdateRow({
            id: "fire_ceg",
            thesisId: "t_ceg",
            type: "TRIGGER_FIRED",
            triggerId: rung.id,
            runId: null,
            timestamp: new Date(Date.now() - 86_400_000),
          }),
        ],
      },
      args: BOOK_READ,
      quotes: { CEG: 263.46 },
    });

    expect(crashed).toBe(false);
    const rows = thesesIn((result as { data?: unknown }).data);
    const ceg = rows.find((r) => r.ticker === "CEG");
    expect((ceg?.needsAction as { kind?: string } | null)?.kind).toBe("TRIGGER_FIRED");
    expect(ceg?.kpis).toEqual(conditions);
  });
});
