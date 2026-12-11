/**
 * A stand-in funds board for the wire tests and the sample day (expert
 * review 1.14-10): three funds, a sector's and two industries'. Made-up numbers.
 */
import type { FundsBoard } from "@/lib/market-data/funds-board";

export const STANDIN_FUNDS_BOARD: FundsBoard = {
  asOf: "2026-11-10",
  rows: [
    { fund: "SMH", name: "Semiconductors & Semiconductor Equipment", level: "industry", code: "453010", vsSpy: 12.4 },
    { fund: "XLK", name: "Information Technology", level: "sector", code: "45", vsSpy: 6.1 },
    { fund: "XBI", name: "Biotechnology", level: "industry", code: "352010", vsSpy: -3.2 },
  ],
  missing: [],
};
