/**
 * portfolio-block.ts — the portfolio context: two reads of an agent's context
 * (lib/agent/engine/parts.ts), loaded together, each printed under its own
 * heading and both under "## Market and portfolio". The market's numbers and
 * its digest are tools' (get_market_context, get_writeups).
 *
 * - **Portfolio snapshot:** the account's numbers, written by code when the
 *   request is built (lib/portfolio/snapshot.ts). The same text the 8 PM
 *   digest reads.
 * - **Portfolio digest:** the newest 8 PM digest's write-up, stamped with when
 *   it was written.
 *
 * A part that can't be read says so in one line; it is never silently left
 * out. The house rules say how to weigh the block (lib/agent/engine/agents/rules.md).
 */
import { newestWriteup } from "@/lib/agent/writeups";
import { loadPortfolioSnapshot } from "@/lib/portfolio/load-snapshot";
import { portfolioPieceText } from "@/lib/portfolio/snapshot";

export { portfolioPieceText };
import { etStamp as stamp } from "@/lib/market-data/market-numbers";

export const BLOCK_HEADING = "## Market and portfolio";
/** How long a run waits for the snapshot before printing that it couldn't be read. The chat waits less (route.ts). */
const SNAPSHOT_WAIT_MS = 15_000;

function withinTime<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** `portfolioDigest: false` leaves the 8 PM digest out, for a reader that must form its own view. */
export interface BlockArgs {
  accountId: string;
  environment: string;
  now?: Date;
  waitMs?: number;
  portfolioDigest?: boolean;
}

/**
 * The block's parts, each a read of its own in the agent engine (lib/agent/engine/parts.ts): portfolio, portfolio_digest.
 * A run recorded before the market became an up-front call kept its market_numbers and market_digest parts too; a replay
 * sends them as its up-front calls' replies.
 */
export type PortfolioPieceId = "market_numbers" | "market_digest" | "portfolio_snapshot" | "portfolio_digest";
/** One part of the block, its own heading first. `unreadable` stands in for the whole block when nothing could be read. */
export interface PortfolioPiece { id: PortfolioPieceId | "unreadable"; text: string }

const UNREADABLE = "The portfolio snapshot and the digest couldn't be read for this request.";

/** The block's parts for one book, in order, without the block's heading. Never throws. */
export async function loadPortfolioPieces(args: BlockArgs): Promise<PortfolioPiece[]> {
  try {
    return await readPieces(args);
  } catch (err) {
    console.warn(`[portfolio-block] the block couldn't be read: ${err instanceof Error ? err.message : err}`);
    return [{ id: "unreadable", text: UNREADABLE }];
  }
}

async function readPieces(args: BlockArgs): Promise<PortfolioPiece[]> {
  const now = args.now ?? new Date();
  const environment = args.environment === "LIVE" ? "LIVE" : "PAPER";
  const wait = args.waitMs ?? SNAPSHOT_WAIT_MS;
  const book = { accountId: args.accountId, environment };
  const { DIGEST_RUN_MODE } = await import("@/lib/agent/digest-writer");
  const [snapshot, digest] = await Promise.all([
    withinTime(loadPortfolioSnapshot({ accountId: args.accountId, environment, now }), wait).catch((err) => {
      console.warn(`[portfolio-block] the snapshot couldn't be read: ${err instanceof Error ? err.message : err}`);
      return null;
    }),
    newestWriteup(book, DIGEST_RUN_MODE, { now }).catch((err) => {
      console.warn(`[portfolio-block] the portfolio digest couldn't be read: ${err instanceof Error ? err.message : err}`);
      return "unreadable" as const;
    }),
  ]);

  if (snapshot === "timeout") console.warn(`[portfolio-block] the snapshot took over ${wait} ms for ${args.accountId} ${environment}`);
  else if (snapshot == null) console.warn(`[portfolio-block] no snapshot for ${args.accountId} ${environment} (no owner, no broker keys, or the broker failed)`);
  const pieces: PortfolioPiece[] = [];
  const read = snapshot && snapshot !== "timeout" ? snapshot : null;
  pieces.push({ id: "portfolio_snapshot", text: portfolioPieceText(read) });
  if (args.portfolioDigest === false) return pieces;
  pieces.push({
    id: "portfolio_digest",
    text: digest === "unreadable" ? "### Portfolio digest\nIt couldn't be read this run." : digest ? `### Portfolio digest (written ${stamp(digest.createdAt)} ET)\n${digest.text}` : "### Portfolio digest\nNone written yet.",
  });
  return pieces;
}
