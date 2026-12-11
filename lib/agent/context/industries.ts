/**
 * industries, "industries against the S&P": the funds board (expert review
 * 1.14-10, lib/market-data/funds-board.ts). Each industry fund over 3 months
 * against the S&P, best to worst, under the market's heading. The sector
 * funds are the market numbers' line and a stock's industry is on its own
 * line, so neither is here (ER-150: a fact is sent once a run). Fail-soft: a
 * read that fails is said, never left out.
 */
import type { Fact } from "./fact";

export const industries: Fact = {
  account: async (run) => {
    const { loadFundsBoard, fundsBoardText, FUNDS_BOARD_HEADING } = await import("@/lib/market-data/funds-board");
    const board = await loadFundsBoard(run.now).catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
    if (typeof board === "string") return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: ${board}.`;
    if (!board) return `${FUNDS_BOARD_HEADING}\nThe funds couldn't be read this run: none is in the morning chart snapshot.`;
    return fundsBoardText(board);
  },
};
