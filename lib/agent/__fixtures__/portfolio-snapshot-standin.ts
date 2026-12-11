/**
 * A stand-in book for the portfolio snapshot's tests: made-up amounts, never
 * the live account's (the repo is public). Two holdings, a sale proposal that
 * keeps coming back and a buy proposed once; nothing bought or sold that day.
 * Its history: $100,000 put in on Oct 1, 2025, down $2,000 over the week,
 * $8,000 over the month and $15,000 over the year.
 */
import { buildSnapshot, type SnapshotInputs } from "@/lib/portfolio/snapshot";

export const STANDIN_INPUTS: SnapshotInputs = {
  day: "2026-11-11",
  live: false,
  at: "2026-11-12T01:00:00.000Z",
  cash: 40_000,
  contributed: 100_000,
  holdings: [
    { ticker: "AAA", shares: 100, avgCost: 200, price: 250, prevClose: 240, analyst: "Analyst One" },
    { ticker: "BBB", shares: 50, avgCost: 400, price: 300, prevClose: 310, analyst: "Analyst Two" },
  ],
  trades: [],
  waiting: [
    {
      side: "SELL",
      ticker: "BBB",
      shares: 50,
      placedAt: "2026-11-11T14:40:00.000Z",
      proposedPrice: 305,
      price: 300,
      firstSale: { at: "2026-10-20T14:40:00.000Z", price: 340, count: 9 },
      firstProposed: "2026-10-20T14:40:00.000Z",
      times: 9,
      note: "BBB closed under your sell line again, and I proposed selling all 50 shares. Nothing new broke at the company today.",
      analyst: "Analyst Two",
    },
    { side: "BUY", ticker: "CCC", shares: 10, placedAt: "2026-11-11T14:35:00.000Z", proposedPrice: 120.4, price: 121, firstProposed: "2026-11-11T14:35:00.000Z", times: 1, note: "CCC crossed your buy level after a strong quarter.", analyst: "Analyst One" },
  ],
  history: {
    // The year starts at Nov 14, 2025 and the month at Oct 14, 2026; the last point becomes the snapshot's $80,000.
    daily: [
      { date: "2025-10-01", equity: 100_000 },
      { date: "2025-11-14", equity: 95_000 },
      { date: "2026-10-14", equity: 88_000 },
      { date: "2026-11-10", equity: 79_500 },
      { date: "2026-11-11", equity: 81_000 },
    ],
    // The week starts at 4 PM ET on Nov 5.
    intraday: [
      { date: "2026-11-05T21:00:00.000Z", equity: 82_000 },
      { date: "2026-11-10T21:00:00.000Z", equity: 79_500 },
      { date: "2026-11-11T21:00:00.000Z", equity: 80_000 },
    ],
    funding: [{ date: "2025-10-01", amount: 100_000 }],
  },
};

export const STANDIN_SNAPSHOT = buildSnapshot(STANDIN_INPUTS);
