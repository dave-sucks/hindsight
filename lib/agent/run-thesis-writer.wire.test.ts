/**
 * The Writer's model call as it goes over the wire: the HTTP body its
 * research call sends (to Anthropic), and what the run keeps about the call,
 * from fixed inputs: a new stock (the Writer's record) and a stock we hold
 * (the Holding refresh's). Kept as a golden file. `UPDATE_WIRE=1` rewrites it.
 *
 * Written first from the Writer's own loop, then rewritten when its research
 * call moved onto the agent runner: the body is the same, byte for byte. The
 * one change is in what the run keeps: the call is named "Main", as every
 * runner call is, where the loop named it "Research".
 *
 * Rewritten for expert review 5.5: the Writer's and the Holding refresh's new
 * words, and the Holding refresh's new facts (its playbook, the business's
 * returns, its playbook's holding triggers). The held stock now carries its
 * ticker and playbook, as every real holding does, so the golden shows the
 * one playbook and its holding triggers rather than every playbook.
 *
 * Rewritten for g-writer-move: the Holding refresh's new words, the other
 * analysts in the book last in its first message, and propose_move after its
 * save (not on the research call, so not in this body).
 *
 * Rewritten for ER-149: edit_triggers (and the Holding refresh's propose_move)
 * are on the research call now, the save is submit_thesis's own, and a
 * refresh sends only what changed.
 */
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { gzipSync } from "zlib";

const saved: string[] = [];
jest.mock("@/lib/prisma", () => ({
  prisma: {
    agentConfig: {
      findUnique: async () => ({
        id: "analyst_pead",
        userId: "user_1",
        accountId: "account_1",
        name: "PEAD Specialist",
        setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"],
        analystPrompt: "I buy the drift after a clean beat-and-raise.",
        directionBias: "LONG",
        sectors: [],
        exclusionList: [],
        marketCapMin: null,
        marketCapMax: null,
        maxOpenPositions: 6,
        tradingEnvironment: "LIVE",
        tradeSize: 8000,
        maxPositionTotal: 16000,
      }),
      // The book's analysts, the run's own first as production reads them, for the other analysts (other_analysts), which the Holding refresh reads (g-writer-move).
      findMany: async () => [{ id: "analyst_pead", name: "PEAD Specialist", enabled: true, description: null, tradeSize: 8000, maxPositionTotal: 16000, maxOpenPositions: 6, setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"] }, { id: "tech_leaders", name: "Tech Leaders", enabled: true, description: "Buys the leaders of a new technology cycle as they break out.", setupIds: ["BASE_BREAKOUT", "MOMENTUM_FLAG"] }],
    },
    thesis: {
      findFirst: async () => null,
      findMany: async () => [],
      findUnique: async () => ({
        id: "thesis_mu",
        ticker: "MU",
        status: "HOLDING",
        setupId: "PEAD",
        direction: "LONG",
        horizon: "SWING",
        coreBelief: "Memory prices keep rising into 2027.",
        company: "Micron Technology",
        triggers: [{ id: "trg_sell", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 600 }, rationale: "Below the 50-day." }],
      }),
    },
    thesisUpdate: { findFirst: async () => null },
    position: { findFirst: async () => null, findMany: async () => [] },
    runEvent: { create: async () => ({}) },
    researchRun: { update: async () => ({}), updateMany: async () => ({ count: 1 }), findUnique: async () => ({ parameters: {} }) },
    runMessage: { create: async ({ data }: { data: { content: string } }) => void saved.push(data.content), deleteMany: async () => ({}) },
    gateRejection: { create: async () => ({}) },
  },
}));
jest.mock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: async () => null }));
jest.mock("@/lib/agent/watchlist-symbols", () => ({ getWatchlistSymbols: async () => [] }));
jest.mock("@/lib/agent/portfolio-block", () => ({ loadPortfolioPieces: async () => [] }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("@/lib/agent/knowledge/load-setup-overrides", () => ({ loadSetupOverrides: async () => ({}) }));
jest.mock("@/lib/agent/knowledge/load-playbook", () => ({
  loadPlaybooks: async () => (setupId: string) => jest.requireActual("@/lib/agent/knowledge/playbooks").playbookTemplates(null, setupId),
  loadPlaybook: async (_account: string, setupId: string) => jest.requireActual("@/lib/agent/knowledge/playbooks").playbookTemplates(null, setupId),
}));
jest.mock("@/lib/performance/load-setup-scorecard", () => ({ loadRecordByPlaybook: async () => ({ PEAD: "Our record: 4 closed, 2 won, on average +0.5 times the risk and 20 days held." }) }));
// The business's returns: two filed fiscal years, so the block is the same on every run.
jest.mock("@/lib/market-data/finnhub-financials", () => ({
  getReportedFinancials: async () => ({
    periods: [2024, 2025].map((y) => ({ period: `${y}-12-31`, filed: `${y + 1}-02-20`, quarter: null, revenue: 1000, grossProfit: 300, operatingIncome: 200, netIncome: 150, freeCashFlow: 140, totalAssets: 1200, currentLiabilities: 200 })),
  }),
}));
jest.mock("@/lib/agent/thesis-research/pull-data", () => ({ pullThesisData: jest.fn() }));
// The stock's row and chart (lib/agent/stock-part.ts) from stand-in market facts: its live quote is a network read.
jest.mock("@/lib/agent/stock-part", () => {
  const real = jest.requireActual("@/lib/agent/stock-part");
  // Each ticker at the price pullOutput gives it below.
  const facts: Record<string, object> = {
    AAON: { price: 78.71, priceAt: "2026-11-18T15:00:00.000Z", dayPct: 1.2, dayVolume: 410_000, snap: null, marketCap: 6.4e9, industry: "Building Products" },
    MU: { price: 650, priceAt: "2026-11-18T15:00:00.000Z", dayPct: -0.8, dayVolume: 9_100_000, snap: null, marketCap: 7.3e11, industry: "Semiconductors & Semiconductor Equipment" },
  };
  return { ...real, loadStockPart: async (t: string, o: { now: Date }) => real.stockPartText(t, facts[t] ?? null, null, o.now) };
});

import { writerResearchPhase } from "./run-thesis-writer";

const GOLDEN = join(__dirname, "__fixtures__", "writer.wire.json");

/** A reply that ends the loop at once: some note, no tool call. */
const REPLY = {
  id: "msg_wire",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-4-6",
  content: [{ type: "text", text: "## Company\nA note." }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

const pullOutput = (ticker: string, price: number) =>
  ({
    ok: true,
    pull: {
      rawDataBlock: `STRUCTURED DATA: $${ticker}`,
      pullErrors: [],
      currentPrice: price,
      chart: { atr14: null, pivot: null, brokenOut: null, sma20: null, sma50: null, daysSinceReport: null },
      companyName: ticker,
      exchange: "NASDAQ",
      pulledAt: "2026-11-18T15:00:00.000Z",
      catalystOnFile: null,
    },
  }) as never;

let sent: Array<{ url: string; body: unknown }> = [];
const realFetch = globalThis.fetch;
const realBase = process.env.ANTHROPIC_BASE_URL;
beforeAll(() => {
  process.env.ANTHROPIC_API_KEY = "sk-ant-wire-test";
  // A base URL set in the shell for something else would send the call elsewhere.
  process.env.ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(REPLY), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
  if (realBase === undefined) Reflect.deleteProperty(process.env, "ANTHROPIC_BASE_URL");
  else process.env.ANTHROPIC_BASE_URL = realBase;
});
beforeEach(() => {
  sent = [];
  saved.length = 0;
  jest.useFakeTimers({ now: new Date("2026-11-18T15:00:00Z"), doNotFake: ["setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "nextTick", "queueMicrotask"] });
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** What the run keeps about the call, without the clock. */
const keptOf = (content: string) => {
  const { startedAt: _s, endedAt: _e, ...rest } = JSON.parse(content) as Record<string, unknown>;
  return rest;
};

const golden = (): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(GOLDEN, "utf8"));
  } catch {
    return {};
  }
};
const wires: Record<string, unknown> = {};
afterAll(() => {
  if (process.env.UPDATE_WIRE) writeFileSync(GOLDEN, JSON.stringify(wires, null, 1) + "\n");
  // Tests run on CI, not a laptop: a changed wire prints the new golden, gzipped, so it can be written from the log
  // (`echo <b64> | base64 -d | gunzip > lib/agent/__fixtures__/writer.wire.json`).
  else if (process.env.CI && JSON.stringify(wires) !== JSON.stringify(golden())) {
    console.log(`WIRE_GOLDEN_GZ_B64 ${gzipSync(JSON.stringify(wires, null, 1) + "\n").toString("base64")}`);
  }
});

it("a new stock: sends the same body and keeps the same record of it", async () => {
  await writerResearchPhase({ childRunId: "writer_wire_aaon", analystId: "analyst_pead", ticker: "AAON", mode: "mint", reason: "A clean beat-and-raise on Nov 17, from the PEAD screen." }, pullOutput("AAON", 78.71));
  expect(sent).toHaveLength(1);
  wires.mint = { calls: sent, kept: saved.map(keptOf) };
  if (!process.env.UPDATE_WIRE) expect(wires.mint).toEqual(golden().mint);
});

it("a stock we hold: sends the same body and keeps the same record of it", async () => {
  await writerResearchPhase(
    { childRunId: "writer_wire_mu", analystId: "analyst_pead", ticker: "MU", mode: "refresh", existingThesisId: "thesis_mu", reason: "Its report is in: refresh the thesis." },
    pullOutput("MU", 650),
  );
  // The run reaches its model call: a database read missing from the mock above throws before it, and UPDATE_WIRE would save an empty wire (review of #1251).
  expect(sent).toHaveLength(1);
  wires.held = { calls: sent, kept: saved.map(keptOf) };
  if (!process.env.UPDATE_WIRE) expect(wires.held).toEqual(golden().held);
});
