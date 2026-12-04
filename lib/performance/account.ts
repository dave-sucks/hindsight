/**
 * The account's own result, for the Trading tab's first figure: its value
 * less the money put in, from the portfolio snapshot, so it is the number the
 * Dashboard shows as All-Time. Null when the broker can't be read.
 */
import { loadPortfolioSnapshot } from "@/lib/portfolio/load-snapshot";

export interface AccountFigure { value: number; contributed: number; gain: number; pct: number }
/** What /api/performance/account answers. */
export interface AccountLoad { account: AccountFigure | null }

export async function loadAccountFigure(opts: { accountId: string; environment: "PAPER" | "LIVE" }): Promise<AccountFigure | null> {
  const s = await loadPortfolioSnapshot(opts).catch((err) => {
    console.warn(`[performance] the account's figure couldn't be read: ${err instanceof Error ? err.message : err}`);
    return null;
  });
  return s?.lifetime ? { value: s.value, contributed: s.lifetime.contributed, gain: s.lifetime.dollars, pct: s.lifetime.pct } : null;
}
