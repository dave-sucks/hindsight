/**
 * get_catalyst_calendar for an analyst (roadmap 13.2). The Catalyst Event
 * PM's list reached 70 days for a buy that can only fire 21–70 days before
 * the event, inside no size or sector fence, and it held nothing.
 *
 * Real rows: MLYS's lorundrostat decision (Dec 22, 2026) and VRTX, both read
 * from the companies' own 8-Ks; their Finnhub profiles as pulled 2026-11-25
 * (MLYS $1.33B Biotechnology, VRTX $141.7B Biotechnology). The Catalyst
 * Event PM's fence: Health Care and IT, $500M–$20B, playbooks PRE_CATALYST,
 * BASE_BREAKOUT, MA_PULLBACK. The PEAD Specialist's playbooks: PEAD,
 * EPISODIC_PIVOT, MA_PULLBACK.
 */
const search = jest.fn();
jest.mock("@/lib/market-data/catalyst-calendar", () => ({ searchCatalystEvents: (q: unknown) => search(q) }));
const PROFILES: Record<string, object> = {
  MLYS: { name: "Mineralys Therapeutics, Inc.", finnhubIndustry: "Biotechnology", marketCapitalization: 1331.0 },
  VRTX: { name: "Vertex Pharmaceuticals Incorporated", finnhubIndustry: "Biotechnology", marketCapitalization: 141654.2 },
};
jest.mock("@/lib/actions/finnhub.actions", () => ({ getStockProfile: async (t: string) => PROFILES[t] ?? null }));
const ANALYSTS: Record<string, { name: string; setupIds: string[] }> = {
  catalyst: { name: "Catalyst Event PM", setupIds: ["PRE_CATALYST", "BASE_BREAKOUT", "MA_PULLBACK"] },
  pead: { name: "PEAD Specialist", setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"] },
};
jest.mock("@/lib/prisma", () => ({
  prisma: { agentConfig: { findUnique: async (q: { where: { id: string } }) => ANALYSTS[q.where.id] ?? null } },
}));

import { getCatalystCalendar } from "./get-catalyst-calendar";
import type { ToolContext } from "@/lib/agent/tool-context";

const event = (ticker: string, company: string, eventDate: string, daysAway: number) => ({
  ticker, company, kind: "PDUFA", eventDate, datePrecision: "day", daysAway, announcedDate: "2026-11-06", quote: "", url: `https://www.sec.gov/${ticker}`,
});
const CATALYST_CTX = { analystId: "catalyst", sectors: ["Health Care", "Information Technology"], marketCapMin: 500e6, marketCapMax: 20e9, watchlist: ["CORT"], positionTickers: [] };
const call = (ctx: object, args: object = {}) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (getCatalystCalendar({ runId: "r", userId: "u", accountId: "a", groupId: (p: string) => p, ...ctx } as unknown as ToolContext) as any).execute(args, {});

beforeEach(() => {
  search.mockReset();
  search.mockResolvedValue({ events: [event("MLYS", "Mineralys Therapeutics", "2026-12-22", 27), event("VRTX", "Vertex Pharmaceuticals", "2027-01-20", 56)], matched: 2, read: 2, truncated: false });
});

describe("for names the analyst doesn't cover", () => {
  it("reads the buy window, 21–70 days before the event, not 0–70", async () => {
    await call(CATALYST_CTX);
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ eventWindowDays: [21, 70] }));
  });

  it("keeps the analyst's size and sectors, and names what fell outside", async () => {
    const r = await call(CATALYST_CTX);
    expect(r.ok).toBe(true);
    expect(r.data.events.map((e: { ticker: string }) => e.ticker)).toEqual(["MLYS"]);
    expect(r.data.outside).toEqual(["$VRTX (market cap $141.7B above maximum $20.0B)"]);
  });

  it("for its own stocks, the whole 70 days and no fence", async () => {
    const r = await call(CATALYST_CTX, { scope: "coverage" });
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ eventWindowDays: [0, 70] }));
    expect(r.data.outside).toEqual([]);
  });
});

describe("an analyst with no pre-catalyst playbook", () => {
  it("is refused, with where its stocks come from (AGIO went to the drift analyst on 2026-11-16)", async () => {
    const r = await call({ analystId: "pead" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("PEAD Specialist has no pre-catalyst playbook, so a dated FDA decision isn't its trade. Find its stocks with run_screen on its own playbooks.");
    expect(search).not.toHaveBeenCalled();
  });
});
