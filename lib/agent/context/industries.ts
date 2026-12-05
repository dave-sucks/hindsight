/**
 * industries, "sectors and industries against the S&P": the funds board
 * (expert review 1.14-10, lib/market-data/funds-board.ts). Each sector's
 * SPDR and each industry fund over 3 months against the S&P, best to worst,
 * with the stocks the account holds and watches in each. The market fact a
 * desk reads before asking what the account is missing. Fail-soft: a read
 * that fails is said, never left out.
 */
import type { Fact } from "./fact";
import { accountTickersOf } from "./rows";

export const industries: Fact = {
  account: async (run) => {
    const { loadFundsBoard, ourPlaces, fundsBoardText, FUNDS_BOARD_HEADING } = await import("@/lib/market-data/funds-board");
    const [board, ours] = await Promise.all([
      loadFundsBoard(run.now).catch((err: unknown) => (err instanceof Error ? err.message : String(err))),
      accountTickersOf(run, run.subject)
        .then((ts) => ourPlaces(ts))
        .catch(() => null),
    ]);
    if (typeof board === "string") return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: ${board}.`;
    if (!board) return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: none is in the morning chart snapshot.`;
    return fundsBoardText(board, ours);
  },
};
