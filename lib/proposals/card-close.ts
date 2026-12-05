/**
 * Where a waiting card stands at the last close (expert review 1.13-4, and the
 * close-pass record 1.13-1 asked for, read when it's shown rather than
 * stored): the close against the line it fired on, its order's limit and a
 * buy's floor. The stock's row says it to every agent, and the card says it to
 * the owner, in the same words. Facts, never a verdict: whether the card still
 * makes sense is the agent's call and the owner's.
 *
 * Pure: no DB.
 */
import { edgeOf } from "@/lib/agent/triggers/distance";
import type { FiredLine } from "@/lib/proposals/staged";

const money = (n: number) => `$${n.toFixed(2)}`;
/** "2.5% under" / "1.3% over" / "at": the close against a level. */
function against(close: number, level: number): string {
  const pct = ((close - level) / level) * 100;
  if (Math.abs(pct) < 0.05) return "at";
  return `${Math.abs(pct).toFixed(1)}% ${pct < 0 ? "under" : "over"}`;
}

/** The close against the line it fired on: still past it, or back on the other side. */
function lineWords(close: number, line: FiredLine): string | null {
  const l = line.lines[0];
  if (!l || !(l.low > 0)) return null;
  if (l.fires === "within") {
    const inside = close >= l.low && (l.high == null || close <= l.high);
    const band = l.high == null ? `${money(l.low)} or higher` : `${money(l.low)}–${money(l.high)}`;
    return `${inside ? "still inside" : "back outside"} the band it fired in (${band})`;
  }
  const edge = edgeOf({ ...l, typed: false, met: false, toLinePct: 0, pastPct: null }, close);
  const past = l.fires === "below" ? close < edge : close > edge;
  return `${against(close, edge)} the line it fired on (${money(edge)}), ${past ? "still past it" : "back on the other side"}`;
}

/**
 * "The last close (Dec 4), $230.10: 2.5% under the line it fired on ($236.00), still past it · 1.3% over its
 * limit ($227.17) · 8.5% over its floor ($212.00)". Null with no close, or nothing to set it against.
 */
export function closeAgainstWords(o: { close: number | null | undefined; asOf?: string | null; line?: FiredLine | null; limit?: number | null; floor?: number | null }): string | null {
  const close = o.close;
  if (close == null || !(close > 0)) return null;
  const parts = [
    o.line ? lineWords(close, o.line) : null,
    o.limit != null && o.limit > 0 ? `${against(close, o.limit)} its limit (${money(o.limit)})` : null,
    o.floor != null && o.floor > 0 ? `${against(close, o.floor)} its floor (${money(o.floor)})` : null,
  ].filter((x): x is string => x != null);
  if (!parts.length) return null;
  const day = o.asOf ? new Date(`${o.asOf}T17:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) : null;
  return `The last close${day ? ` (${day})` : ""}, ${money(close)}: ${parts.join(" · ")}`;
}
