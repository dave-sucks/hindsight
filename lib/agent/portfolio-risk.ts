/**
 * portfolio-risk.ts — open risk ("heat") across the whole account.
 *
 * Heat = Σ over open positions of shares × (price − floor), as % of equity:
 * what the account loses if every floor hits at once. Also the buy's industry
 * and sector: their share of the account after it, with the stocks we hold in
 * each (expert review 1.14-4).
 *
 * Facts, never refusals (DAV-251), and never called limits (expert review
 * 4.1): nothing applies a cap on either, and a number called a limit that
 * stops nothing teaches the agent that limits can be ignored. The book review
 * kept them facts (1.10-4, Dec 4): no limit on total risk or an industry;
 * cash is the one limit across analysts.
 *
 * The floor is the stock's own: its tightest protective sale on its triggers
 * (load-account-risk.ts). A holding with no floor, or one the price has
 * already passed, has no working floor: it is named with what we hold,
 * because nothing sells it, never counted as $0 at risk.
 */

import { gicsPlace } from "@/lib/universe/gics";

export interface RiskHolding {
  symbol: string;
  direction: string;
  qty: number;
  price: number;
  stop: number | null;
  /** The stock's saved GICS sub-industry code (lib/universe/stock-gics.ts); null until it is classified. */
  gics: string | null;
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
  /** Each holding with what we hold at today's price and its GICS sub-industry, for the industry and sector shares. */
  held: { symbol: string; value: number; gics: string | null }[];
}

export function openRisk(holdings: RiskHolding[], equity: number): OpenRisk {
  let riskDollars = 0;
  const perName: OpenRisk["perName"] = [];
  const unstopped: Unfloored[] = [];
  const held: OpenRisk["held"] = [];
  for (const h of holdings) {
    const value = Math.abs(h.qty * h.price);
    held.push({ symbol: h.symbol, value, gics: h.gics });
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
  return { riskDollars, riskPct: equity > 0 ? (riskDollars / equity) * 100 : 0, perName, unstopped, held };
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

const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);

/**
 * "Semiconductors & Semiconductor Equipment, with NVDA: 24.0% of the account with this add; Information Technology,
 * with NVDA, PLTR and IOT: 49.0%." The stock's industry and sector (its saved GICS place, expert review 1.14-4):
 * each one's whole share of the account after the trade, the stock's own holding included, and the other stocks we
 * hold in it. A fact, never a limit (the owner's call, Dec 4). A stock not classified yet says so.
 */
export function industryShareLine(
  current: OpenRisk,
  gics: string | null | undefined,
  symbol: string,
  opts: { equity?: number | null; tradeNotional?: number; trade?: "buy" | "add" } = {},
): string | null {
  const place = gicsPlace(gics);
  if (!place) return `${symbol}'s industry isn't classified yet, so its industry and sector share can't be added up.`;
  if (!(opts.equity != null && opts.equity > 0)) return null;
  const level = (len: number) => {
    const code = place.subIndustry.code.slice(0, len);
    const inIt = current.held.filter((h) => h.gics?.startsWith(code));
    const others = inIt.filter((h) => h.symbol !== symbol).map((h) => h.symbol);
    const pct = ((inIt.reduce((a, h) => a + h.value, 0) + (opts.tradeNotional ?? 0)) / opts.equity!) * 100;
    return { others, pct };
  };
  const ind = level(6);
  const sec = level(2);
  const withOthers = (o: string[]) => (o.length ? `, with ${andList(o)}` : "");
  return (
    `${place.industry.name}${withOthers(ind.others)}: ${ind.pct.toFixed(1)}% of the account with this ${opts.trade ?? "buy"}; ` +
    `${place.sector.name}${withOthers(sec.others)}: ${sec.pct.toFixed(1)}%.`
  );
}
