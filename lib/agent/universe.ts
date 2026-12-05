/**
 * Universe helpers — shared by agent tools that need to check whether a
 * ticker's sector and market cap are in the analyst's fence.
 *
 * Match semantics (see docs/UNIVERSE_HANDOFF.md):
 *   - empty array / null numeric = no filter on that dimension
 *   - AND across non-empty dimensions, OR within a dimension
 *   - exclusionList wins (hard reject)
 *   - watchlist + open positions bypass the fence — enforced in-code here,
 *     not just at the prompt layer
 *
 * The ticker's sector is its saved GICS sector (`StockInfo.gicsSubIndustry`,
 * read through `gicsPlace`), never the vendor's word. A stock not yet
 * classified has no sector, and the sector check is inconclusive for it.
 */

import { normalizeSector } from "@/lib/universe/canonical";

export interface UniverseFence {
  sectors?: string[];
  marketCapMin?: number | null;
  marketCapMax?: number | null;
  exclusionList?: string[];
  /**
   * Tickers the analyst already holds. Bypasses the sector / cap
   * checks — an existing position is always in-scope for analysis.
   */
  positionTickers?: string[];
  /**
   * Tickers on the analyst's watchlist. Bypasses the fence like positions
   * do, so a watchlisted ticker never gets flagged "outside universe".
   */
  watchlistTickers?: string[];
}

export interface TickerFacts {
  ticker: string;
  /** The saved GICS sector name, or null when the stock isn't classified yet. */
  sector?: string | null;
  marketCap?: number | null; // dollars
}

export interface UniverseCheck {
  /** true = every non-empty dimension is satisfied and the ticker is NOT excluded */
  inUniverse: boolean;
  /** true only for hard-reject exclusionList hits */
  excluded: boolean;
  /** one-line reasons the ticker failed (empty if inUniverse) */
  failedReasons: string[];
  /** dimension values that matched (for UI / narration) */
  matched: {
    sector?: string;
    marketCapOk?: boolean;
    /** When the ticker bypassed the fence due to being held or watchlisted. */
    bypass?: "position" | "watchlist";
  };
}

/**
 * Is the ticker on the analyst's exclusionList? Hard reject — wins over
 * every other dimension. Used to block place_trade and manage_watchlist ADD.
 */
export function isExcluded(ticker: string, fence: UniverseFence): boolean {
  const list = fence.exclusionList;
  if (!list?.length) return false;
  const upper = ticker.toUpperCase().trim();
  return list.some((e) => e.toUpperCase().trim() === upper);
}

/**
 * Full Universe check given the analyst's fence and the ticker's facts.
 * Returns a structured result the tool can include in its data payload for
 * UI rendering + narration hints.
 *
 * When a dimension on the analyst side is empty (e.g. no sectors set),
 * that dimension is considered satisfied (no filter). If a dimension is set
 * but the ticker's facts don't include the corresponding field, the check
 * is inconclusive — we treat that as "satisfied" (don't block on missing
 * data) and record it so the caller can narrate "data missing" if useful.
 */
export function checkUniverse(facts: TickerFacts, fence: UniverseFence): UniverseCheck {
  const failedReasons: string[] = [];
  const matched: UniverseCheck["matched"] = {};
  const upperTicker = facts.ticker.toUpperCase().trim();

  // 1. Exclusion — hard reject (wins even over held positions)
  if (isExcluded(facts.ticker, fence)) {
    return {
      inUniverse: false,
      excluded: true,
      failedReasons: [`$${upperTicker} is on the exclusion list`],
      matched: {},
    };
  }

  // 2. Position / watchlist bypass — a ticker the analyst already owns or is
  // watching is always in-scope for analysis. The fence exists to CONTROL
  // discovery; it should never block review of known holdings. This is now
  // enforced by code (not just prompt narration), so a prompt-layer wobble
  // can't cause the agent to silently drop held positions.
  if (fence.positionTickers?.some((t) => t.toUpperCase().trim() === upperTicker)) {
    return {
      inUniverse: true,
      excluded: false,
      failedReasons: [],
      matched: { bypass: "position" },
    };
  }
  if (fence.watchlistTickers?.some((t) => t.toUpperCase().trim() === upperTicker)) {
    return {
      inUniverse: true,
      excluded: false,
      failedReasons: [],
      matched: { bypass: "watchlist" },
    };
  }

  // 3. Sectors (AND dimension): the saved GICS sector against the fence.
  if (fence.sectors?.length) {
    const fence11 = fence.sectors.map((s) => normalizeSector(s) ?? s);
    if (facts.sector && fence11.includes(facts.sector)) {
      matched.sector = facts.sector;
    } else if (facts.sector) {
      failedReasons.push(`sector ${facts.sector} not in [${fence.sectors.join(", ")}]`);
    }
    // No saved sector: not classified yet, so the check is inconclusive.
  }

  // 4. Market cap (AND dimension — value must fall inside [min, max])
  if (fence.marketCapMin != null || fence.marketCapMax != null) {
    const cap = facts.marketCap;
    if (cap != null) {
      let capOk = true;
      if (fence.marketCapMin != null && cap < fence.marketCapMin) {
        capOk = false;
        failedReasons.push(`market cap ${formatCap(cap)} below minimum ${formatCap(fence.marketCapMin)}`);
      }
      if (fence.marketCapMax != null && cap > fence.marketCapMax) {
        capOk = false;
        failedReasons.push(`market cap ${formatCap(cap)} above maximum ${formatCap(fence.marketCapMax)}`);
      }
      matched.marketCapOk = capOk;
    }
  }

  return {
    inUniverse: failedReasons.length === 0,
    excluded: false,
    failedReasons,
    matched,
  };
}

/** Short human label for a dollar amount. 500_000_000 → "$500M". */
export function formatCap(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "—";
  if (amount >= 1_000_000_000_000) return `$${(amount / 1_000_000_000_000).toFixed(1)}T`;
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(0)}M`;
  return `$${amount.toFixed(0)}`;
}
