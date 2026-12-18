/**
 * Each analyst's line with its room (bookAnalysts): a run reads the analysts and their slots now; a
 * scored case gives the slots and the analysts that were on as they stood on
 * its day (scripts/hero-case-from-run.ts), so a pause since doesn't show.
 */
const findMany = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: { agentConfig: { findMany: (a: unknown) => findMany(a) }, position: { findMany: jest.fn(async () => []) } } }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/agent/watchlist-symbols", () => ({ getWatchlistSymbols: jest.fn() }));
import { bookAnalysts } from "./analyst-scope";
import { analystCells } from "./analyst-brief";

const analyst = (id: string, name: string, enabled: boolean) => ({
  id, name, enabled, exclusionList: [], sectors: [], marketCapMin: null, marketCapMax: null, maxOpenPositions: 5, tradeSize: 8000, maxPositionTotal: 16000,
});
const BOOK = { accountId: "acct", environment: "LIVE" as const };

beforeEach(() => findMany.mockReset());

it("a run names a paused analyst as paused", async () => {
  findMany.mockResolvedValue([analyst("cat", "Catalyst Event PM", false)]);
  const [a] = await bookAnalysts(BOOK, ["cat"]);
  expect(analystCells(a).slice(0, 2)).toEqual(["Catalyst Event PM (cat)", "paused: no new buys · live"]);
  expect(findMany.mock.calls[0][0].where).toMatchObject({ tradingEnvironment: "LIVE" });
});

it("a past day's case reads who was on that day, not today's pause, and counts the day's slots", async () => {
  findMany.mockResolvedValue([analyst("cat", "Catalyst Event PM", false)]);
  const [a] = await bookAnalysts(BOOK, ["cat"], { rows: [{ analystId: "cat", symbol: "PRAX", status: "PENDING_APPROVAL" }], on: ["cat"] });
  const [, status, , , positions] = analystCells(a);
  expect(status).toBe("on · live");
  expect(positions).toBe("1 of 5 — 4 free. 1 buy waiting for the owner's approval counts in that.");
  expect(findMany.mock.calls[0][0].where).toEqual({ accountId: "acct", id: { in: ["cat"] } });
});
