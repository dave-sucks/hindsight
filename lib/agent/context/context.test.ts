/**
 * Context read one way: one loader per fact, keyed to the run's subject
 * (./bundles.ts). Every record reads inside its subject's bundle; a thesis
 * brings its own playbook only; the analyst's room comes where a buy is a
 * choice; the analyst's book is its get_theses read as the model is handed
 * it, and a stock's row and situations are one read.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { prismaDouble, positionRow, agentConfigRow, thesisRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID } from "@/lib/replay";
import { AGENTS } from "@/lib/agent/engine/agents";
import { BUNDLES, type SubjectKind } from "./bundles";
import type { ContextRun } from "./fact";
import { HEADLINES_DEADLINE_MS } from "./headlines";

const NOW = new Date("2026-11-18T14:00:00Z");
const IN_BOOK = { userId: "user_1", accountId: REPLAY_ACCOUNT_ID, environment: "PAPER" as const };
const thesisRun = (ticker: string, thesisId: string | null, toolset?: ContextRun["toolset"]): ContextRun => ({
  subject: { kind: "thesis", ...IN_BOOK, analystId: REPLAY_ANALYST_ID, ticker, thesisId },
  now: NOW,
  toolset,
});

type Context = typeof import("./index");
async function withDb<T>(seed: Parameters<typeof prismaDouble>[0], fn: (c: Context) => Promise<T>, alter?: (db: ReturnType<typeof prismaDouble>) => void): Promise<T> {
  const db = prismaDouble(seed);
  alter?.(db);
  let out: T | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    out = await fn(await import("./index"));
  });
  jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
  return out as T;
}

const analyst = agentConfigRow({ id: REPLAY_ANALYST_ID, name: "Case Analyst", setupIds: ["PEAD", "MA_PULLBACK"], maxOpenPositions: 4 });

describe("every record reads inside its subject's bundle", () => {
  it.each(AGENTS.map((r) => [r.id, r] as const))("%s", async (_id, r) => {
    expect(await withDb({}, async ({ outsideItsBundle }) => outsideItsBundle(r))).toEqual([]);
  });

  it("every fact has a loader for exactly the subjects whose bundle has it", async () => {
    const { FACTS, PIECES } = await withDb({}, async (c) => c);
    for (const kind of Object.keys(BUNDLES) as SubjectKind[]) {
      const loaded = Object.entries(FACTS).filter(([, f]) => f[kind]).map(([id]) => id);
      expect([kind, [...loaded].sort()]).toEqual([kind, BUNDLES[kind].filter((id) => !PIECES.includes(id)).sort()]);
    }
  });

  it("refuses a run about another subject", async () => {
    const { loadContext } = await withDb({}, async (c) => c);
    const trigger = AGENTS.find((r) => r.id === "trigger_run")!;
    await expect(loadContext(trigger, { subject: { kind: "account", ...IN_BOOK }, now: NOW })).rejects.toThrow("trigger_run is about thesis, and its run is about account");
  });
});

describe("a thesis brings its own playbook, and its analyst's to pick from", () => {
  const seed = { agentConfig: [analyst], thesis: [thesisRow({ id: "t1", ticker: "NVDA", setupId: "PEAD", status: "HOLDING" })] };

  it("the stock's playbook: its own only", async () => {
    const text = await withDb(seed, async ({ FACTS }) => FACTS.the_playbook.thesis!(thesisRun("NVDA", "t1") as never));
    expect(text).toContain("## $NVDA's playbook");
    expect(text).toContain("Post-earnings drift");
    // The playbook as Settings → Playbook shows it: nothing says which lines are on the stock (ER-189).
    expect(text).toContain("Its lines for a stock we hold:\n");
    expect(text).not.toMatch(/On the stock|Not on it/);
    expect(text).not.toContain("Pullback to a rising moving average");
  });

  it("a stock with no playbook says so; one not written yet has none to read (expert review 2.5-2)", async () => {
    const none = { agentConfig: [analyst], thesis: [thesisRow({ id: "t2", ticker: "NVDA", setupId: null, status: "WATCHING" })] };
    expect(await withDb(none, async ({ FACTS }) => FACTS.the_playbook.thesis!(thesisRun("NVDA", "t2") as never))).toBe("## $NVDA's playbook\nnone");
    expect(await withDb({ agentConfig: [analyst] }, async ({ FACTS }) => FACTS.the_playbook.thesis!(thesisRun("AAON", null) as never))).toBeNull();
  });

  it("the analyst's playbooks, which the Writer picks from: every one, whatever the stock's", async () => {
    const text = await withDb(seed, async ({ FACTS }) => FACTS.playbooks.thesis!(thesisRun("NVDA", "t1") as never));
    expect(text).toContain("Post-earnings drift");
    expect(text).toContain("Pullback to a rising moving average");
  });
});

describe("the analyst's room, where a buy is one of the choices", () => {
  const seed = {
    agentConfig: [analyst],
    position: [positionRow({ id: "p1", analystId: REPLAY_ANALYST_ID, symbol: "NVDA", status: "OPEN" })],
  };

  // In the first message (docs/plans/TOOLS.md, the stable prefix): the analyst's text is the same on every run, with no room.
  it("on a stock it doesn't hold", async () => {
    const [room, text] = await withDb(seed, async ({ FACTS }) => Promise.all([FACTS.analyst_room.thesis!(thesisRun("WST", "t2") as never), FACTS.the_analyst.thesis!(thesisRun("WST", "t2") as never)]));
    expect(room).toBe("Positions: 1 of 4 — 3 free. It holds $NVDA.");
    expect(text).not.toContain("Positions:");
  });

  it("not on a stock it holds: an add takes no new slot", async () => {
    const room = await withDb(seed, async ({ FACTS }) => FACTS.analyst_room.thesis!(thesisRun("NVDA", "t1") as never));
    expect(room).toBeNull();
  });
});

describe("reads through the run's own tools", () => {
  // The stand-in get_theses: its table at a line's depth, its stocks in a situation (`inASituation` of them) at a row's.
  const bookTool = (asked: unknown[], inASituation: number) =>
    ({
      get_theses: {
        execute: async (input: { detail?: string }) => (asked.push(input), { ok: true, ui: "thesis-card", summary: "s", data: { count: input.detail === "line" ? 2 : inASituation } }),
        // The tool's text (lib/agent/theses-text.ts), as it hands it to the model.
        toModelOutput: ({ input }: { input: { detail?: string } }) => ({
          type: "text",
          value: input.detail === "line" ? "2 theses (1 active, 1 watching)\n\nNVDA | held\nWST | watch" : "1 stock: 1 held, 0 watching.\n\n### NVDA\nid: t_nvda",
        }),
      },
    }) as unknown as ContextRun["toolset"];

  it("the analyst's book is its get_theses reads, as the model is handed them: the table, then its stocks in a situation", async () => {
    const asked: unknown[] = [];
    const text = await withDb({}, async ({ FACTS }) =>
      FACTS.the_book.analyst!({ subject: { kind: "analyst", ...IN_BOOK, analystId: REPLAY_ANALYST_ID }, now: NOW, toolset: bookTool(asked, 1) } as never),
    );
    // Every stock a line, then the stocks in a situation at a row's depth, the analyst's (lib/agent/context/the-book.ts, BOOK_READ).
    const { BOOK_READ } = jest.requireActual<typeof import("@/lib/agent/context/the-book")>("@/lib/agent/context/the-book");
    expect(asked).toEqual([{ detail: "line", analyst: REPLAY_ANALYST_ID }, { ...BOOK_READ, analyst: REPLAY_ANALYST_ID }]);
    // The tool's own texts under the book's heading, the second under its own: one writer of a read (ER-150 item 7).
    expect(text).toBe(
      "## Your book, as of 9:00 AM ET\n2 theses (1 active, 1 watching)\n\nNVDA | held\nWST | watch\n\n## Your stocks in a situation\n1 stock: 1 held, 0 watching.\n\n### NVDA\nid: t_nvda",
    );
  });

  it("with no stock in a situation, the book is its table and no second heading", async () => {
    const asked: unknown[] = [];
    const text = await withDb({}, async ({ FACTS }) =>
      FACTS.the_book.analyst!({ subject: { kind: "analyst", ...IN_BOOK, analystId: REPLAY_ANALYST_ID }, now: NOW, toolset: bookTool(asked, 0) } as never),
    );
    expect(asked).toHaveLength(2);
    expect(text).toBe("## Your book, as of 9:00 AM ET\n2 theses (1 active, 1 watching)\n\nNVDA | held\nWST | watch");
  });

  it("a stock's row and its situations are one read", async () => {
    let reads = 0;
    const row = { id: "t1", ticker: "NVDA", status: "HOLDING", direction: "LONG", situations: ["SALE_FIRED"], triggers: [] };
    // The read's one list: the stock's table row, its thesis beside it.
    const data = { detail: "full", stocks: { asOf: null, rows: [{ id: "t1", ticker: "NVDA", status: "held", situations: ["Possible sell"], thesis: row }] } };
    const toolset = { get_theses: { execute: async () => (reads++, { ok: true, data }) } } as unknown as ContextRun["toolset"];
    const run = thesisRun("NVDA", "t1", toolset);
    const [stock, situations] = await withDb({}, async ({ FACTS }) => Promise.all([FACTS.the_stock.thesis!(run as never), FACTS.situations.thesis!(run as never)]));
    expect(reads).toBe(1);
    expect(stock).toContain("## $NVDA, the stock and its thesis");
    expect(situations).toContain("## Its situations\nThe situations $NVDA is in, and what each asks:\n\nPossible sell\n");
  });
});

/** Vendor reads doubled for one test: each module is the real one with the named exports replaced, and put back after. */
async function withVendors<T>(mocks: Record<string, Record<string, unknown>>, fn: () => Promise<T>): Promise<T> {
  for (const [path, over] of Object.entries(mocks)) jest.doMock(path, () => ({ ...jest.requireActual(path), ...over }));
  try {
    return await fn();
  } finally {
    for (const path of Object.keys(mocks)) jest.dontMock(path);
  }
}

const analystRun = { subject: { kind: "analyst" as const, ...IN_BOOK, analystId: REPLAY_ANALYST_ID }, now: NOW };
const report = (symbol: string, reportDate: string) => ({
  symbol,
  reportDate,
  hour: "amc",
  epsActual: 1.2,
  epsEstimate: 1,
  surprisePct: 20,
  revenueActual: null,
  revenueEstimate: null,
  quarter: 3,
  year: 2026,
});
const window = (...reports: ReturnType<typeof report>[]) => ({ reported: new Map(reports.map((r) => [r.symbol, r])), upcoming: new Map() });
const filing = (ticker: string, filedDate: string, tier: string) => ({ ticker, filedDate, tier, url: `https://sec.gov/${ticker}`, form: "8-K", rootForm: "8-K", items: ["5.02"] });
const filings = (...list: ReturnType<typeof filing>[]) => ({ byTicker: new Map(list.map((f) => [f.ticker, [f]])) });

describe("this_week: what came out on the analyst's stocks", () => {
  const seed = {
    thesis: [
      thesisRow({ id: "t1", ticker: "NVDA", status: "WATCHING" }),
      thesisRow({ id: "t2", ticker: "AMD", status: "HOLDING", analystId: "analyst_other" }),
      thesisRow({ id: "t3", ticker: "INTC", status: "PASSED" }),
    ],
    position: [
      positionRow({ id: "p1", analystId: REPLAY_ANALYST_ID, symbol: "msft", status: "OPEN" }),
      positionRow({ id: "p2", analystId: "analyst_other", symbol: "TSLA", status: "OPEN" }),
    ],
  };

  it("shows only this analyst's held and watched stocks, never another analyst's or the market's", async () => {
    const fetchBookFilings = jest.fn(async () => filings(filing("NVDA", "2026-11-17", "RED")));
    const fetchEarningsWindow = jest.fn(async () => window(report("NVDA", "2026-11-16"), report("MSFT", "2026-11-17"), report("AMD", "2026-11-17"), report("TSLA", "2026-11-17"), report("INTC", "2026-11-17")));
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.analyst!(analystRun as never)),
    );
    expect((fetchBookFilings.mock.calls[0] as unknown as [{ tickers: string[] }])[0].tickers.sort()).toEqual(["MSFT", "NVDA"]);
    expect(text).toContain("## Your stocks this week");
    expect(text).toContain("- MSFT 2026-11-17: Reported 2026-11-17");
    expect(text).toContain("- NVDA 2026-11-16: Reported 2026-11-16");
    expect(text).toContain("- NVDA 2026-11-17: 8-K");
    expect(text).not.toMatch(/AMD|TSLA|INTC/);
  });

  it("a calendar that can't be read doesn't stop the run, and is said: the filings on its stocks still show", async () => {
    const fetchEarningsWindow = jest.fn(async () => {
      throw new Error("calendar down");
    });
    const fetchBookFilings = jest.fn(async () => filings(filing("NVDA", "2026-11-17", "MATERIAL")));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.analyst!(analystRun as never)),
    );
    spy.mockRestore();
    expect(text).toContain("Serious and material filings in the last 7 days:");
    expect(text).toContain("- NVDA 2026-11-17: 8-K");
    expect(text).not.toContain("Reported in the last");
    expect(text).toContain("The earnings calendar couldn't be read (calendar down)");
  });

  it("a calendar that answers with an error is said even when nothing else came out, never read as a quiet week", async () => {
    const fetchEarningsWindow = jest.fn(async () => ({ ...window(), error: "Finnhub 429" }));
    const fetchBookFilings = jest.fn(async () => filings());
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.analyst!(analystRun as never)),
    );
    expect(text).toContain("## Your stocks this week");
    expect(text).toContain("The earnings calendar couldn't be read (Finnhub 429)");
  });

  it("an EDGAR read that throws is said, and the reports still show", async () => {
    const fetchEarningsWindow = jest.fn(async () => window(report("NVDA", "2026-11-16")));
    const fetchBookFilings = jest.fn(async () => {
      throw new Error("EDGAR 503");
    });
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.analyst!(analystRun as never)),
    );
    expect(text).toContain("- NVDA 2026-11-16: Reported 2026-11-16");
    expect(text).toContain("The filings couldn't be read: EDGAR couldn't be read: EDGAR 503");
  });

  it("an EDGAR read that comes back with an error is said even when nothing else came out, never read as a quiet week", async () => {
    const fetchEarningsWindow = jest.fn(async () => window());
    const fetchBookFilings = jest.fn(async () => ({ byTicker: new Map(), error: "EDGAR timed out" }));
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.analyst!(analystRun as never)),
    );
    expect(text).toBe("## Your stocks this week\nThe filings couldn't be read: EDGAR timed out");
  });
});

describe("the_analyst on the account: each analyst's line with its room, as the chat at the portfolio level reads it (expert review 5.7-5, ER-150)", () => {
  it("lists every analyst of this book that is on, and a paused one only while it holds or watches a stock in it", async () => {
    const inBook = (agentConfigId: string) => ({ researchRun: { agentConfigId, agentConfig: { accountId: REPLAY_ACCOUNT_ID, tradingEnvironment: "PAPER" } } });
    const seed = {
      agentConfig: [
        agentConfigRow({ id: "a_on", name: "Tech Leaders", enabled: true, maxOpenPositions: 4 }),
        agentConfigRow({ id: "a_paused", name: "Catalyst Event PM", enabled: false, maxOpenPositions: 5 }),
        agentConfigRow({ id: "a_gone", name: "Old Desk", enabled: false }),
        // The other book's analyst: a paper run lists no live analyst (the #1250 review).
        agentConfigRow({ id: "a_live", name: "Live Desk", enabled: true, tradingEnvironment: "LIVE" }),
      ],
      thesis: [thesisRow({ id: "t1", ticker: "PRAX", status: "WATCHING", ...inBook("a_paused") }), thesisRow({ id: "t2", ticker: "OLD", status: "PASSED", ...inBook("a_gone") })],
      position: [],
    };
    const text = await withDb(seed, async ({ FACTS }) => FACTS.the_analyst.account!({ subject: { kind: "account", ...IN_BOOK }, now: NOW } as never));
    expect(text).toMatch(/^## The analysts\nAnalyst \| Status \| /);
    expect(text).toContain("\nTech Leaders (a_on) | on · paper | ");
    expect(text).toContain("\nCatalyst Event PM (a_paused) | paused: no new buys · paper | ");
    expect(text).not.toContain("Old Desk");
    expect(text).not.toContain("Live Desk");
  });
});

describe("this_week and headlines on the account: every stock it holds and watches (expert review 5.8)", () => {
  const inBook = (agentConfigId: string, accountId = REPLAY_ACCOUNT_ID, tradingEnvironment = "PAPER") => ({ researchRun: { agentConfigId, agentConfig: { accountId, tradingEnvironment } } });
  const seed = {
    thesis: [
      thesisRow({ id: "t1", ticker: "NVDA", status: "WATCHING", ...inBook(REPLAY_ANALYST_ID) }),
      thesisRow({ id: "t2", ticker: "AMD", status: "HOLDING", ...inBook("analyst_other") }),
      thesisRow({ id: "t3", ticker: "INTC", status: "PASSED", ...inBook(REPLAY_ANALYST_ID) }),
      thesisRow({ id: "t4", ticker: "ORCL", status: "WATCHING", ...inBook("analyst_live", REPLAY_ACCOUNT_ID, "LIVE") }),
    ],
    position: [positionRow({ id: "p1", analystId: "analyst_other", symbol: "msft", status: "OPEN" }), positionRow({ id: "p2", symbol: "TSLA", status: "OPEN", environment: "LIVE" })],
  };
  const accountRun = { subject: { kind: "account" as const, ...IN_BOOK }, now: NOW };

  it("this week reads every analyst's held and watched stocks in this book, and no other book's", async () => {
    const fetchBookFilings = jest.fn(async () => filings(filing("AMD", "2026-11-17", "MATERIAL")));
    const fetchEarningsWindow = jest.fn(async () => window(report("MSFT", "2026-11-17"), report("ORCL", "2026-11-17")));
    const text = await withVendors({ "@/lib/agent/triggers/earnings": { fetchEarningsWindow }, "@/lib/market-data/sec-filings": { fetchBookFilings } }, () =>
      withDb(seed, async ({ FACTS }) => FACTS.this_week.account!(accountRun as never)),
    );
    expect((fetchBookFilings.mock.calls[0] as unknown as [{ tickers: string[] }])[0].tickers).toEqual(["AMD", "MSFT", "NVDA"]);
    expect(text).toContain("- MSFT 2026-11-17: Reported 2026-11-17");
    expect(text).toContain("- AMD 2026-11-17: 8-K");
    expect(text).not.toMatch(/ORCL|TSLA|INTC/);
  });

  it("headlines: each stock's news since the last close that names it, at most 3, newest first; a stock with none is left out and one that can't be read is named", async () => {
    // Wed Nov 18, 9:00 AM ET: the last close was Tue Nov 17 at 4:00 PM ET (21:00 UTC).
    const at = (iso: string) => Date.parse(iso) / 1000;
    const news: Record<string, unknown> = {
      AMD: [
        { headline: "AMD before the close", source: "A", datetime: at("2026-11-17T20:00:00Z") },
        { headline: "AMD after the close", source: "B", datetime: at("2026-11-17T22:00:00Z") },
        { headline: "AMD overnight", source: "C", datetime: at("2026-11-18T03:00:00Z") },
        { headline: "AMD Overnight", source: "D", datetime: at("2026-11-18T02:00:00Z") },
        { headline: "AMD pre-market", source: "E", datetime: at("2026-11-18T12:00:00Z") },
        { headline: "Top movers: chips lead", source: "G", datetime: at("2026-11-18T12:30:00Z") },
        { headline: "AMD oldest after the close", source: "F", datetime: at("2026-11-17T21:30:00Z") },
      ],
      NVDA: [],
    };
    const finnhub = jest.fn(async (path: string) => {
      const sym = path.match(/symbol=([A-Z]+)/)![1];
      return sym in news ? { data: news[sym] } : { data: null, error: "429" };
    });
    const text = await withVendors({ "@/lib/agent/research-helpers": { finnhub } }, () => withDb(seed, async ({ FACTS }) => FACTS.headlines.account!({ ...accountRun, now: new Date("2026-11-18T14:00:00Z") } as never)));
    expect(finnhub.mock.calls.map(([p]) => p).sort()).toEqual([
      "/company-news?symbol=AMD&from=2026-11-17&to=2026-11-18",
      "/company-news?symbol=MSFT&from=2026-11-17&to=2026-11-18",
      "/company-news?symbol=NVDA&from=2026-11-17&to=2026-11-18",
    ]);
    expect(text).toBe(
      [
        "## Headlines on our stocks since the last close",
        "News since the close on Tue Nov 17 (4:00 PM ET) whose title names the company, up to 3 a stock, newest first.",
        "- AMD: AMD pre-market (E, Wed 7:00 AM) · AMD overnight (C, Tue 10:00 PM) · AMD after the close (B, Tue 5:00 PM)",
        "1 stock more had none.",
        "The news on MSFT couldn't be read this run.",
      ].join("\n"),
    );
  });

  const headlinesWith = (finnhub: jest.Mock, now = new Date("2026-11-18T14:00:00Z")) =>
    withVendors({ "@/lib/agent/research-helpers": { finnhub } }, () => withDb(seed, async ({ FACTS }) => FACTS.headlines.account!({ ...accountRun, now } as never)));

  it("headlines: a failed read is said as failed, never as no headlines: an error, a reply that isn't a list, and every read failing", async () => {
    const someFail = await headlinesWith(jest.fn(async (path: string) => (path.includes("AMD") ? { data: { error: "bad" } } : path.includes("MSFT") ? { data: null, error: "429" } : { data: [] })));
    expect(someFail).toContain("None of the 1 stock read had a headline since then.");
    expect(someFail).toContain("The news on AMD, MSFT couldn't be read this run.");
    const allFail = await headlinesWith(jest.fn(async () => ({ data: null, error: "Finnhub /company-news returned 500" })));
    expect(allFail).toContain("The news on our stocks couldn't be read this run: none of the 3 stocks came back.");
    expect(allFail).not.toMatch(/had a headline|had none/);
  });

  it("headlines: a stock whose news isn't back by the deadline couldn't be read", async () => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
    try {
      const pending = headlinesWith(jest.fn((path: string) => (path.includes("NVDA") ? new Promise(() => {}) : Promise.resolve({ data: [] }))));
      await jest.advanceTimersByTimeAsync(HEADLINES_DEADLINE_MS);
      const text = await pending;
      expect(text).toContain("None of the 2 stocks read had a headline since then.");
      expect(text).toContain("The news on NVDA couldn't be read this run.");
    } finally {
      jest.useRealTimers();
    }
  });

  it("industries: the industry funds, no stock under them (a stock's industry is on its line, ER-150), and a board that can't be read is said", async () => {
    const actual = jest.requireActual("@/lib/market-data/funds-board");
    const board = { asOf: "2026-11-17", rows: [{ fund: "SMH", name: "Semiconductors & Semiconductor Equipment", level: "industry", code: "453010", vsSpy: 9 }], missing: ["KCE"] };
    const read = (loadFundsBoard: () => Promise<unknown>) =>
      withVendors({ "@/lib/market-data/funds-board": { ...actual, loadFundsBoard } }, () => withDb(seed, async ({ FACTS }) => FACTS.industries.account!(accountRun as never)));
    const text = await read(async () => board);
    expect(text).toContain("\n- Semiconductors & Semiconductor Equipment (SMH, industry) +9.0\n");
    expect(text).not.toContain("NVDA");
    expect(text).toContain("Not in the morning chart snapshot: KCE.");
    expect(await read(async () => Promise.reject(new Error("the snapshot table couldn't be read")))).toBe(
      "### Industries against the S&P\nThe funds couldn't be read this run: the snapshot table couldn't be read.",
    );
  });

  it("headlines: after a half day the news runs from its 1:00 PM close", async () => {
    // Mon Nov 30, 9:00 AM ET: the last session was Fri Nov 27, the half day after Thanksgiving.
    const text = await headlinesWith(jest.fn(async () => ({ data: [] })), new Date("2026-11-30T14:00:00Z"));
    expect(text).toContain("News since the close on Fri Nov 27 (1:00 PM ET)");
  });
});

describe("stock_data: the stock's data, its returns read live unless the run hands them over", () => {
  const year = (period: string, filed: string) => ({
    period,
    periodStart: null,
    year: Number(period.slice(0, 4)),
    quarter: null,
    form: "10-K",
    filed,
    revenue: 100,
    costOfRevenue: 40,
    grossProfit: 60,
    operatingIncome: 20,
    pretaxIncome: 18,
    interestExpense: null,
    netIncome: 15,
    dilutedEps: 1,
    depreciation: null,
    operatingCashFlow: null,
    capex: null,
    freeCashFlow: null,
    cash: null,
    totalAssets: 120,
    currentLiabilities: 20,
    equity: null,
  });

  it("reads the business's returns from its filed annual statements when the run hands none over", async () => {
    const getReportedFinancials = jest.fn(async () => ({ periods: [year("2025-12-31", "2026-02-20")] }));
    const run = thesisRun("NVDA", "t1");
    const text = await withVendors({ "@/lib/market-data/finnhub-financials": { getReportedFinancials } }, () =>
      withDb({}, async ({ FACTS }) => FACTS.stock_data.thesis!({ ...run, given: { stockData: "## NVDA data block" } } as never)),
    );
    expect(getReportedFinancials).toHaveBeenCalledWith("NVDA", "annual", 12);
    expect(text).toMatch(/^## NVDA data block\n\n## \$NVDA's returns, from its filed annual statements\n/);
    expect(text).toContain("Fiscal year 2025");
    expect(text).toContain("Return on capital");
  });

  it("leaves the returns out, and reads nothing, when the run hands over none (quality: null)", async () => {
    const getReportedFinancials = jest.fn();
    const run = thesisRun("NVDA", "t1");
    const text = await withVendors({ "@/lib/market-data/finnhub-financials": { getReportedFinancials } }, () =>
      withDb({}, async ({ FACTS }) => FACTS.stock_data.thesis!({ ...run, given: { stockData: "## NVDA data block", quality: null } } as never)),
    );
    expect(getReportedFinancials).not.toHaveBeenCalled();
    expect(text).toBe("## NVDA data block");
  });

  it("is nothing for a run that pulled no data: the stock's row and chart are the stock's (the_stock), said once", async () => {
    const getReportedFinancials = jest.fn();
    const run = thesisRun("NVDA", "t1");
    const text = await withVendors({ "@/lib/market-data/finnhub-financials": { getReportedFinancials } }, () =>
      withDb({}, async ({ FACTS }) => FACTS.stock_data.thesis!(run as never)),
    );
    expect(getReportedFinancials).not.toHaveBeenCalled();
    expect(text).toBeNull();
  });

  it("a stock with no thesis yet (the Writer's first look) is its row and chart line, as get_stocks writes them", async () => {
    const part = "## $NVDA, its row and chart\n(the stock's row and chart line)";
    const loadStockPart = jest.fn(async () => part);
    const run = thesisRun("NVDA", null as never);
    const text = await withVendors({ "@/lib/agent/stock-part": { loadStockPart } }, () => withDb({}, async ({ FACTS }) => FACTS.the_stock.thesis!(run as never)));
    expect(loadStockPart).toHaveBeenCalledWith("NVDA", expect.objectContaining({ now: NOW }));
    expect(text).toBe(part);
  });
});

describe("the_book in the chat: pinned, the analyst's get_theses read; at the portfolio level, the account's stock table", () => {
  const chatRun = (analystId: string | null, toolset: unknown) => ({ subject: { kind: "chat" as const, ...IN_BOOK, analystId }, now: NOW, toolset });

  it("pinned to an analyst, the chat gets the analyst's book, named in the read: its get_theses reads every analyst's", async () => {
    // The reads as the model reads them (thesesForModel's shape): the table's lines, then a block a stock in a situation.
    const execute = jest.fn(async (input: { detail?: string }) =>
      input.detail === "line"
        ? { ok: true, summary: "1 thesis (1 watching)", data: { count: 1, detail: "line", stocks: ["NVDA | watch"] } }
        : { ok: true, summary: "1 thesis (1 watching)", data: { count: 1, detail: "row", stocks: ["### NVDA\nStatus: watch"] } },
    );
    const text = await withDb({}, async ({ FACTS }) => FACTS.the_book.chat!(chatRun(REPLAY_ANALYST_ID, { get_theses: { execute } }) as never));
    const { BOOK_READ } = jest.requireActual<typeof import("@/lib/agent/context/the-book")>("@/lib/agent/context/the-book");
    expect(execute).toHaveBeenNthCalledWith(1, { detail: "line", analyst: REPLAY_ANALYST_ID }, expect.anything());
    expect(execute).toHaveBeenNthCalledWith(2, { ...BOOK_READ, analyst: REPLAY_ANALYST_ID }, expect.anything());
    // No text from this stand-in tool: the read's one writer writes it (lib/agent/theses-text.ts).
    expect(text).toBe("## Your book, as of 9:00 AM ET\n1 thesis (1 watching)\n\nNVDA | watch\n\n## Your stocks in a situation\n1 thesis (1 watching)\n\n### NVDA\nStatus: watch");
  });

  it("at the portfolio level, the chat gets the account's stock table, as the Portfolio Manager reads it, and no analyst's book (ER-150 review)", async () => {
    const execute = jest.fn();
    const table = { asOf: null, rows: [] };
    const loadStockTable = jest.fn(async () => table);
    const text = await withVendors(
      { "@/lib/agent/stock-table-load": { loadStockTable }, "@/lib/actions/api-keys.actions": { resolveAlpacaCredentials: async () => null } },
      () => withDb({}, async ({ FACTS }) => FACTS.the_book.chat!(chatRun(null, { get_theses: { execute } }) as never)),
    );
    const { stockTableText } = jest.requireActual<typeof import("@/lib/agent/context/the-book")>("@/lib/agent/context/the-book");
    expect(loadStockTable).toHaveBeenCalledWith(expect.objectContaining({ accountId: IN_BOOK.accountId, environment: IN_BOOK.environment }));
    expect(text).toBe(stockTableText(table));
    expect(execute).not.toHaveBeenCalled();
  });
});

describe("the_analyst in the chat at the portfolio level: each analyst's room", () => {
  const chatRun = { subject: { kind: "chat" as const, ...IN_BOOK, analystId: null }, now: NOW };
  const seed = {
    agentConfig: [
      agentConfigRow({ id: REPLAY_ANALYST_ID, name: "Case Analyst", maxOpenPositions: 4, createdAt: new Date("2026-01-01") }),
      agentConfigRow({ id: "analyst_paused", name: "Paused Analyst", enabled: false, createdAt: new Date("2026-01-02") }),
      agentConfigRow({ id: "analyst_elsewhere", name: "Another Account's Analyst", accountId: "account_other", createdAt: new Date("2026-01-03") }),
    ],
    position: [positionRow({ id: "p1", analystId: REPLAY_ANALYST_ID, symbol: "NVDA", status: "OPEN" })],
  };

  it("lists each of the account's working analysts as its line: its slots, its trade size and the most in one stock (ER-150)", async () => {
    const text = await withDb(seed, async ({ FACTS }) => FACTS.the_analyst.chat!(chatRun as never));
    expect(text).toContain("## The analysts\nAnalyst | Status | For | Positions | Trade size | Most in one stock | Playbooks\n");
    expect(text).toMatch(new RegExp(`\\nCase Analyst \\(${REPLAY_ANALYST_ID}\\) \\| on · paper \\| [^|]*\\| 1 of 4 — 3 free\\. \\| \\$14,000 \\| \\$28,000 \\| `));
    expect(text).not.toContain("Paused Analyst");
    expect(text).not.toContain("Another Account's Analyst");
  });

  it("when the analysts can't be read, the room is left out rather than failing the chat", async () => {
    const text = await withDb(
      seed,
      async ({ FACTS }) => FACTS.the_analyst.chat!(chatRun as never),
      (db) => {
        (db as unknown as { agentConfig: { findMany: () => Promise<never> } }).agentConfig.findMany = async () => {
          throw new Error("database down");
        };
      },
    );
    expect(text).toBeNull();
  });
});

describe("manager_writeup, look_back_writeup and reviewer_writeup: each account agent's newest write-up as of the run, a fact each", () => {
  const writeup = (id: string, message: string, createdAt: Date, mode = "PORTFOLIO_MANAGER") => ({
    id,
    runId: `run_${id}`,
    type: "writeup",
    title: "Portfolio Manager write-up",
    message,
    createdAt,
    run: { accountId: REPLAY_ACCOUNT_ID, environment: "PAPER", mode },
  });
  const accountRun = { subject: { kind: "account" as const, ...IN_BOOK }, now: NOW };

  it("reads the newest write-up written by the run's now, never one written after it", async () => {
    const seed = {
      runEvent: [
        writeup("w_old", "The older memo.", new Date("2026-11-10T15:00:00Z")),
        writeup("w_last", "The memo as of the run.", new Date("2026-11-17T15:00:00Z")),
        writeup("w_after", "A memo from after the run.", new Date("2026-11-19T15:00:00Z")),
      ],
    };
    const text = await withDb(seed, async ({ FACTS }) => FACTS.manager_writeup.account!(accountRun as never));
    expect(text).toBe("## Portfolio Manager's write-up\nWritten Tue, Nov 17:\n\nThe memo as of the run.");
  });

  it("each fact reads its own agent's, however old, whole: the Portfolio Manager's, the look back's and the Market Reviewer's, links and all", async () => {
    const seed = {
      runEvent: [
        writeup("md_last", "The market this morning. [CPI](https://www.bls.gov/cpi/) is Thursday.", new Date("2026-11-17T14:00:00Z"), "MARKET_REVIEWER"),
        writeup("pd_last", "The account's evening.", new Date("2026-11-17T01:00:00Z"), "PORTFOLIO_DIGEST"),
        writeup("pm_old", "The older memo.", new Date("2026-11-10T15:00:00Z")),
        writeup("lb_old", "The week before's review.", new Date("2026-11-07T22:00:00Z"), "LOOK_BACK"),
        writeup("lb_last", "Last Friday's review.", new Date("2026-11-13T22:00:00Z"), "LOOK_BACK"),
        writeup("pm_last", "Tuesday's memo.", new Date("2026-11-17T15:00:00Z")),
      ],
    };
    const [manager, lookBack, reviewer] = await withDb(seed, async ({ FACTS }) =>
      Promise.all([FACTS.manager_writeup.account!(accountRun as never), FACTS.look_back_writeup.account!(accountRun as never), FACTS.reviewer_writeup.account!(accountRun as never)]),
    );
    expect(manager).toBe("## Portfolio Manager's write-up\nWritten Tue, Nov 17:\n\nTuesday's memo.");
    expect(lookBack).toBe("## Look back's write-up\nWritten Fri, Nov 13:\n\nLast Friday's review.");
    // The Market Reviewer carries the dates ahead over with their links: its own digest comes whole.
    expect(reviewer).toBe("## Market Reviewer's write-up\nWritten Tue, Nov 17:\n\nThe market this morning. [CPI](https://www.bls.gov/cpi/) is Thursday.");
  });

  it("another book's write-ups are not this book's", async () => {
    const other = { ...writeup("w_live", "The live book's memo.", new Date("2026-11-17T15:00:00Z")), run: { accountId: REPLAY_ACCOUNT_ID, environment: "LIVE", mode: "PORTFOLIO_MANAGER" } };
    const text = await withDb({ runEvent: [other] }, async ({ FACTS }) => FACTS.manager_writeup.account!(accountRun as never));
    expect(text).toBe("## Portfolio Manager's write-up\nNone written yet.");
  });

  it("with only a write-up from after the run's now, says none is written yet", async () => {
    const seed = { runEvent: [writeup("w_after", "A review from after the run.", new Date("2026-11-19T15:00:00Z"), "LOOK_BACK")] };
    const text = await withDb(seed, async ({ FACTS }) => FACTS.look_back_writeup.account!(accountRun as never));
    expect(text).toBe("## Look back's write-up\nNone written yet.");
  });
});

describe("discovery_picks: the hunters' picks as of the run, each hunter's line and its picks of the last 7 days", () => {
  // NOW is Wed Nov 18, 9:00 AM ET: the last closed session is Tue Nov 17.
  const accountRun = { subject: { kind: "account" as const, ...IN_BOOK }, now: NOW };
  const bars = (ticker: string, closes: number[]) =>
    ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17", "2026-11-18"].map((date, i) => ({ ticker, date, open: closes[i], close: closes[i] }));
  const pick = (id: string, ticker: string, createdAt: string, mode: "ON" | "TRIAL" = "ON", agent = "discovery_earnings_winners") => ({ id, accountId: REPLAY_ACCOUNT_ID, runId: "r", agent, analystId: REPLAY_ANALYST_ID, ticker, mode, brief: "Why.", writerRunId: null, createdAt: new Date(createdAt) });
  const seed = {
    agentConfig: [analyst],
    dailyPrice: [...bars("SPY", [100, 100, 100, 100, 101, 100, 100, 100, 100, 100, 101, 102, 150]), ...bars("AAA", [10, 10, 10, 10, 11, 10, 10, 10, 10, 10, 11, 12, 99]), ...bars("BBB", [20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 21, 22, 99])],
    discoveryPick: [
      // An old pick: bought Oct 19, its 5 days graded on Oct 23, before the week.
      pick("p_old", "AAA", "2026-10-16T22:30:00Z"),
      pick("p_week", "BBB", "2026-11-13T23:30:00Z", "TRIAL"),
      pick("p_after", "AAA", "2026-11-18T23:30:00Z"),
    ],
  };

  it("says each hunter's line over its picks made by then, and a line for each pick of the last 7 days or come due in them", async () => {
    const text = await withDb(seed, async ({ FACTS }) => FACTS.discovery_picks.account!(accountRun as never));
    expect(text).toContain("## The hunters' picks");
    expect(text).toContain("### Earnings winners: 2 picks against the S&P · 5 days: 1 of 1 beat it");
    // Picked Fri Nov 13 after the close: bought at Mon Nov 16's open; its 5 days not yet stored.
    expect(text).toContain("- BBB for Case Analyst, picked Nov 13, on Trial, not sent: 5 days due Nov 20 · 20 days due Dec 11 · 60 days due Feb 5");
    // The pick made after the run's moment is not read.
    expect(text).not.toContain("Nov 18,");
    // The old pick's 5-day grade came due Oct 23, before the week: it has no line.
    expect(text).not.toContain("- AAA");
    // Nothing stored after the last closed session is read (Nov 18's 99s).
    expect(text).not.toMatch(/\+[0-9]{3}/);
  });

  it("with no picks, says so", async () => {
    expect(await withDb({ agentConfig: [analyst] }, async ({ FACTS }) => FACTS.discovery_picks.account!(accountRun as never))).toBe("## The hunters' picks\nNo discovery agent has picked a stock yet.");
  });
});
