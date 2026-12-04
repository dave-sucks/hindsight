/**
 * industries, "industries leading the market": the strongest industries by
 * their stocks' median 3-month return against the S&P, each with the stocks
 * the account holds and watches in it (gap g-industry-leaders, with expert
 * review 5.7-4; lib/market-data/industry-leaders.ts). The market fact a desk
 * reads before asking what the account is missing. Fail-soft: a read that
 * fails is said, never left out.
 */
import type { Fact } from "./fact";
import { accountTickersOf } from "./rows";

export const industries: Fact = {
  account: async (run) => {
    const { loadIndustryLeaders, industryLeadersText } = await import("@/lib/market-data/industry-leaders");
    const [leaders, ours] = await Promise.all([
      loadIndustryLeaders(run.now).catch((err: unknown) => (err instanceof Error ? err.message : String(err))),
      accountTickersOf(run, run.subject).catch(() => null),
    ]);
    if (typeof leaders === "string") return `## Industries leading the market\nThe industries couldn't be ranked this run: ${leaders}.`;
    return industryLeadersText(leaders, ours);
  },
};
