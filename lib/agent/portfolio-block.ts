/**
 * portfolio-block.ts: the market and portfolio texts a run recorded before
 * ER-189 kept, one piece each, for a replay. A run now reads them as its
 * up-front calls (get_market_context, get_writeups, get_positions); a replay
 * sends a recorded piece as that call's reply (lib/agent/engine/calls.ts,
 * recordedReply).
 */
import { portfolioPieceText } from "@/lib/portfolio/snapshot";

export { portfolioPieceText };

/** A recorded piece's id: the market's numbers, the Market Reviewer's digest, the portfolio snapshot, the 8 PM digest. */
export type PortfolioPieceId = "market_numbers" | "market_digest" | "portfolio_snapshot" | "portfolio_digest";
/** One recorded piece, its own heading first. `unreadable` stood in for all of them when nothing could be read. */
export interface PortfolioPiece { id: PortfolioPieceId | "unreadable"; text: string }
