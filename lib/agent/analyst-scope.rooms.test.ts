/**
 * Each analyst's room line: a run reads the analysts and their slots now; a
 * scored case gives the slots and the analysts that were on as they stood on
 * its day (scripts/hero-case-from-run.ts), so a pause since doesn't show.
 */
const findMany = jest.fn();
jest.mock("@/lib/prisma", () => ({ prisma: { agentConfig: { findMany: (a: unknown) => findMany(a) }, position: { findMany: jest.fn(async () => []) } } }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/agent/watchlist-symbols", () => ({ getWatchlistSymbols: jest.fn() }));
import { analystRoomLines } from "./analyst-scope";

const analyst = (id: string, name: string, enabled: boolean) => ({
  id, name, enabled, exclusionList: [], sectors: [], marketCapMin: null, marketCapMax: null, maxOpenPositions: 5, tradeSize: 8000, maxPositionTotal: 16000,
});
const BOOK = { accountId: "acct", environment: "LIVE" as const };

beforeEach(() => findMany.mockReset());

it("a run names a paused analyst as paused", async () => {
  findMany.mockResolvedValue([analyst("cat", "Catalyst Event PM", false)]);
  const [line] = await analystRoomLines(BOOK, ["cat"]);
  expect(line).toMatch(/^Catalyst Event PM \(paused: no new buys\): /);
  expect(findMany.mock.calls[0][0].where).toMatchObject({ tradingEnvironment: "LIVE" });
});

it("a past day's case reads who was on that day, not today's pause, and counts the day's slots", async () => {
  findMany.mockResolvedValue([analyst("cat", "Catalyst Event PM", false)]);
  const [line] = await analystRoomLines(BOOK, ["cat"], { rows: [{ analystId: "cat", symbol: "PRAX", status: "PENDING_APPROVAL" }], on: ["cat"] });
  expect(line).toMatch(/^Catalyst Event PM: Positions: 1 of 5/);
  expect(line).not.toMatch(/paused/);
  expect(findMany.mock.calls[0][0].where).toEqual({ accountId: "acct", id: { in: ["cat"] } });
});
