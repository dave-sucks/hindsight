/**
 * portfolio-risk.ts — open risk ("heat") across the whole account.
 *
 * Heat = Σ over open positions of shares × (price − floor), as % of equity:
 * what the account loses if every floor hits at once. Also the other stocks
 * we hold in the buy's industry and their share of the account.
 *
 * Facts, never refusals (DAV-251), and never called limits (expert review
 * 4.1): nothing applies a cap on either, and a number called a limit that
 * stops nothing teaches the agent that limits can be ignored. Whether they
 * become the owner's settings is the book review's (1.10).
 *
 * The floor is the stock's own: its tightest protective sale on its triggers
 * (load-account-risk.ts). A holding with no floor, or one the price has
 * already passed, has no working floor: it is named with what we hold,
 * because nothing sells it, never counted as $0 at risk.
 */

export interface RiskHolding {
  symbol: string;
  direction: string;
  qty: number;
  price: number;
  stop: number | null;
  industry: string | null;
}

/** A holding nothing sells: no floor, or a floor the price has passed (its price). */
export interface Unfloored {
  symbol: string;
  /** What we hold, at today's price. */
  value: number;
  /** The floor the price has passed; null when there is none. */
  passed: number | null;
}

export interface OpenRisk {
  riskDollars: number;
  riskPct: number;
  perName: { symbol: string; riskDollars: number }[];
  /** Holdings with no working floor. */
  unstopped: Unfloored[];
  /** Each industry's holdings, with what we hold at today's price. */
  byIndustry: Map<string, { symbol: string; value: number }[]>;
}

export function openRisk(holdings: RiskHolding[], equity: number): OpenRisk {
  let riskDollars = 0;
  const perName: OpenRisk["perName"] = [];
  const unstopped: Unfloored[] = [];
  const byIndustry = new Map<string, { symbol: string; value: number }[]>();
  for (const h of holdings) {
    const value = Math.abs(h.qty * h.price);
    if (h.industry) byIndustry.set(h.industry, [...(byIndustry.get(h.industry) ?? []), { symbol: h.symbol, value }]);
    if (h.stop == null || !(h.stop > 0)) {
      unstopped.push({ symbol: h.symbol, value, passed: null });
      continue;
    }
    const perShare = h.direction === "SHORT" ? h.stop - h.price : h.price - h.stop;
    // A floor the price has passed sells nothing: the holding has no working floor (MU, Dec 1: $804 over a $700 price).
    if (perShare <= 0) {
      unstopped.push({ symbol: h.symbol, value, passed: h.stop });
      continue;
    }
    const r = perShare * h.qty;
    riskDollars += r;
    perName.push({ symbol: h.symbol, riskDollars: r });
  }
  perName.sort((a, b) => b.riskDollars - a.riskDollars);
  return { riskDollars, riskPct: equity > 0 ? (riskDollars / equity) * 100 : 0, perName, unstopped, byIndustry };
}

const $ = (n: number) => `$${Math.round(n).toLocaleString()}`;

/** "No working floor: MU, about $21,700 held, its $804.00 floor passed; nothing sells it." Null when every holding has one. */
export function noFloorLine(current: OpenRisk): string | null {
  if (!current.unstopped.length) return null;
  const each = current.unstopped.map((u) => `${u.symbol}, about ${$(u.value)} held${u.passed != null ? `, its $${u.passed.toFixed(2)} floor passed` : ""}`);
  return `No working floor: ${each.join("; ")}; nothing sells ${each.length > 1 ? "them" : "it"}.`;
}

/** "If every floor hit after this buy, the account would lose 5.8% ($6,640). Biggest: …" Facts; no limit is named, since none applies. */
export function heatLine(current: OpenRisk, equity: number, addedRisk = 0): string {
  const dollars = current.riskDollars + addedRisk;
  const after = equity > 0 ? (dollars / equity) * 100 : 0;
  const top = current.perName.slice(0, 3).map((p) => `${p.symbol} ${$(p.riskDollars)}`).join(", ");
  const none = noFloorLine(current);
  return (
    `If every floor hit ${addedRisk > 0 ? "after this buy" : "now"}, the account would lose ${after.toFixed(1)}% (${$(dollars)}).` +
    (top ? ` Biggest: ${top}.` : "") +
    (none ? ` ${none}` : "")
  );
}

const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/**
 * "Our third Technology stock, with IOT and PLTR: together with this buy, 14.2% of the account." The other stocks we
 * hold in the buy's industry and their combined share, as a fact; null when we hold none there.
 */
export function industryLine(
  current: OpenRisk,
  industry: string | null | undefined,
  symbol: string,
  opts: { equity?: number | null; buyNotional?: number } = {},
): string | null {
  if (!industry) return null;
  const held = (current.byIndustry.get(industry) ?? []).filter((h) => h.symbol !== symbol);
  if (held.length === 0) return null;
  const n = held.length + 1;
  const names = held.map((h) => h.symbol);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  const total = held.reduce((a, h) => a + h.value, 0) + (opts.buyNotional ?? 0);
  const share = opts.equity != null && opts.equity > 0 ? `: together with this buy, ${((total / opts.equity) * 100).toFixed(1)}% of the account` : "";
  return `Our ${ORDINAL[n - 1] ?? `${n}th`} ${industry} stock, with ${list}${share}.`;
}
