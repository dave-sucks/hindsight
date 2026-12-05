/**
 * backfill-gics.test.ts — what the unattended paths (first sight, the
 * quarterly sweep) save: only a sure pick (expert review 1.14-8).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/research-helpers", () => ({ finnhub: jest.fn() }));
jest.mock("@/lib/actions/stock-info", () => ({ normalizeExchange: (x: string) => x }));

import { isSurePick } from "./backfill-gics";

describe("isSurePick", () => {
  it("a pick with no flag is saved", () => {
    expect(isSurePick({ code: "45301020", flags: [] })).toBe(true);
  });
  it("a flag (model unsure, a second model or a hint disagrees) leaves it empty; no pick is no save", () => {
    expect(isSurePick({ code: "45301020", flags: ["model unsure"] })).toBe(false);
    expect(isSurePick({ code: "45301020", flags: ["second model: Semiconductor Materials & Equipment"] })).toBe(false);
    expect(isSurePick({ code: "45301020", flags: ["SPDR says Industrials"] })).toBe(false);
    expect(isSurePick({ code: null, flags: [] })).toBe(false);
  });
});
