/**
 * A stand-in industries ranking for the wire tests and the sample day (gap
 * g-industry-leaders): two industries, MU in the first. Made-up numbers.
 */
import type { IndustryLeaders } from "@/lib/market-data/industry-leaders";

export const STANDIN_INDUSTRY_LEADERS: IndustryLeaders = {
  from: "2026-08-07",
  to: "2026-11-10",
  ranked: [
    { industry: "Semiconductors", vsSpy: 12.4, stocks: 40 },
    { industry: "Biotechnology: Pharmaceutical Preparations", vsSpy: 8.1, stocks: 210 },
  ],
  industryOf: new Map([["MU", "Semiconductors"], ["AAA", "Semiconductors"]]),
};

