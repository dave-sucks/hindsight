import { formatCurrency } from "@/lib/format";
import { shareOfMove } from "@/lib/agent/expectation";

/** "Jan 22", from YYYY-MM-DD. */
const shortDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * How far this trade has come toward what its buy expected: "Expects $412 by Jan 22 · 38% of the way there", from
 * its Order's priced expectation, what we paid and today's price (`shareOfMove`, the agent's own rule). `today` is
 * YYYY-MM-DD in Eastern time; past the date and short of the price, it says so. Pure.
 */
export function expectationLine(
  trade: { paid: number; to: number; deadline: string },
  price: number | null,
  today: string,
): string {
  const head = `Expects ${formatCurrency(trade.to)} by ${shortDate(trade.deadline)}`;
  if (price == null) return head;
  if (price >= trade.to) return `${head} · reached`;
  const late = today > trade.deadline ? " · past its date" : "";
  if (price < trade.paid) return `${head} · ${formatCurrency(trade.paid - price)} under what we paid${late}`;
  const moved = shareOfMove(trade.paid, trade.to, price);
  return moved == null ? `${head}${late}` : `${head} · ${moved}% of the way there${late}`;
}
