/**
 * market-replay.ts — what a playbook would have bought on the whole US
 * market over a range of days, and how each buy ended (lib/market-replay).
 * No model is asked anything. The expert review's units run it (docs/PRINCIPLES.md
 * §8: "what it would have found on the whole market").
 *
 *   npx tsx --env-file=.env.local scripts/market-replay.ts --playbook MA_PULLBACK,COMPOUNDER_ACCUMULATION \
 *     --from 2026-09-01 --to 2026-12-01 [--account <id>] [--analyst "Secular Compounder"] \
 *     [--cache <dir>] [--out docs/plans/market-replay]
 *
 * With --peers it runs the MU and NVDA test instead (--focus MU,NVDA): every
 * playbook with a buy of its own, daily over a long range, on the
 * semiconductor and AI-hardware stocks over the same floors, chosen by
 * industry and not by how they did (PEER_INDUSTRIES); a timeline for each
 * focus stock beside what our book did, and every peer pick in a CSV.
 *
 *   npx tsx --env-file=.env.local scripts/market-replay.ts --peers --focus MU,NVDA --playbook all \
 *     --from 2023-01-03 --to 2026-12-01 --account <id> --analyst "COMPOUNDER_ACCUMULATION=Secular Compounder"
 *
 * Each playbook runs twice: as the catalog writes it, and, with --account, as
 * that account runs it (its playbook list and numbers, its rules and its
 * analyst's, and Stop when buying). The best ten are marked with what the
 * account's book did with each stock. The database is read inside a
 * read-only transaction.
 *
 * Data, cached under --cache so a second run makes no calls: the listed
 * stocks (Nasdaq's screener for the cap, Finnhub's symbol list for the type),
 * Alpaca's split-adjusted SIP daily bars, and, for a playbook whose test
 * reads them, Finnhub's filed annual statements, paced under the key's
 * 60-a-minute limit with room left for the app.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import pg from "pg";
import { fetchAllBarPages, type AlpacaBar } from "@/lib/market-data/alpaca-bar-pages";
import { BAR_ADJUSTMENT, MARKET_DATA_FEED } from "@/lib/alpaca";
import type { DailyBar, PriceStructure } from "@/lib/market-data/price-structure";
import { getReportedFinancials, type ReportedPeriod } from "@/lib/market-data/finnhub-financials";
import { businessQuality } from "@/lib/market-data/business-quality";
import { getSetup, isNamedSetup, SETUPS, type Setup, type SetupId } from "@/lib/agent/knowledge/setups";
import { playbookTemplates, playbookRefs, templateSentence } from "@/lib/agent/knowledge/playbooks";
import { parseSetupOverrides } from "@/lib/agent/knowledge/setup-overrides";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { effectiveAutoStop } from "@/lib/trading/auto-stop";
import type { Trigger } from "@/lib/agent/triggers/types";
import { replayMarket, type Pick, type ReplayResult, type ReplayRules } from "@/lib/market-replay/engine";
import { belongs, belongsLines, readsQuality, verdict, wholeMarket, type Verdict } from "@/lib/market-replay/belongs";
import { DOLLAR_VOLUME_SESSIONS, liquidOn, MIN_DOLLAR_VOLUME, MIN_MARKET_CAP, UNIVERSE_WORDS, type Listing } from "@/lib/market-replay/universe";
import { baseRates, bestTen, bestTenTable, countsLines, endingsTable, picksTable, ratesTable, type BookMark } from "@/lib/market-replay/report";


// ── Arguments ────────────────────────────────────────────────────────────

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const OWN_BUY = SETUPS.filter((s) => s.triggers.some((t) => t.action === "ENTER" && t.writtenOn === "WATCH"));
/** "all": the playbooks with a buy of their own and a test numbers can decide; the rest would watch every stock and read as nothing. */
// The drift's and the event's tests read a report day or a decision date, which only the case set carries (g-case-events).
const BUY_PLAYBOOKS = OWN_BUY.filter((s) => wholeMarket(s.id)).map((s) => s.id);
const NOT_REPLAYABLE = OWN_BUY.filter((s) => !wholeMarket(s.id));
const playbooks = arg("playbook") === "all" ? BUY_PLAYBOOKS : (arg("playbook") ?? "").split(",").filter(Boolean);
const peersMode = process.argv.includes("--peers");
const focus = (arg("focus") ?? "").split(",").filter(Boolean);
/** "Name" for every playbook, or "SETUP=Name,SETUP=Name" for one analyst per playbook. */
const analystArg = arg("analyst");
const analystFor = (id: string): string | undefined =>
  analystArg?.includes("=") ? analystArg.split(",").map((x) => x.split("=")).find(([k]) => k.trim() === id)?.[1]?.trim() : analystArg;
const analystNames = [...new Set(playbooks.map(analystFor).filter((x): x is string => !!x))];
const from = arg("from");
const to = arg("to");
const accountId = arg("account");
const cache = arg("cache") ?? join(tmpdir(), "market-replay");
const outDir = arg("out") ?? "docs/plans/market-replay";
if (!playbooks.length || !from || !to || playbooks.some((p) => !isNamedSetup(p)) || (peersMode && !focus.length)) {
  console.error("usage: npx tsx --env-file=.env.local scripts/market-replay.ts --playbook <SETUP_ID>[,…] --from YYYY-MM-DD --to YYYY-MM-DD [--account <id>] [--analyst <name>] [--cache <dir>] [--out <dir>]");
  process.exit(1);
}
mkdirSync(join(cache, "financials"), { recursive: true });
mkdirSync(outDir, { recursive: true });

const DAY = 86_400_000;
/** Bars before the first day: the chart reads 260 sessions, and the screen 50 before that. */
const WARMUP_DAYS = 460;
/** Today's cap this far under the floor still comes in, so a stock that fell since is screened on its cap then. */
const LISTING_CAP_FLOOR = 3e8;
/** One statements call every this many ms: 46 a minute, leaving the app room under Finnhub's 60. */
const FINNHUB_SPACING_MS = 1300;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.error("[market-replay]", ...a);

async function cached<T>(file: string, get: () => Promise<T>): Promise<T> {
  const path = join(cache, file);
  if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8")) as T;
  const v = await get();
  writeFileSync(path, JSON.stringify(v));
  return v;
}

// ── The listed stocks ────────────────────────────────────────────────────

const BROWSER = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", Accept: "application/json" };
/** Finnhub's types that are a company's common shares. */
const COMMON = new Set(["Common Stock", "REIT"]);

interface ListedRow {
  symbol: string;
  marketCap: string;
  lastsale: string;
  industry: string;
  sector: string;
}

/**
 * The peer set for the MU and NVDA test, by Nasdaq's industry for the company,
 * fixed before any result is read: chips and the hardware an AI build-out buys
 * (networking, servers, storage, components, power and cooling equipment).
 */
const PEER_INDUSTRIES = [
  "Semiconductors",
  "Electronic Components",
  "Computer Communications Equipment",
  "Computer Manufacturing",
  "Computer peripheral equipment",
  "Electrical Products",
  "Telecommunications Equipment",
  "Radio And Television Broadcasting And Communications Equipment",
];
const PEER_WORDS = `US common stocks whose Nasdaq industry is ${PEER_INDUSTRIES.map((i) => `"${i}"`).join(", ")}, or "Industrial Machinery/Components" in Nasdaq's Technology sector (chip equipment, power and cooling)`;
const isPeer = (r: ListedRow) => PEER_INDUSTRIES.includes(r.industry) || (r.industry === "Industrial Machinery/Components" && r.sector === "Technology");

async function listings(keep: (r: ListedRow) => boolean = () => true): Promise<Map<string, Listing>> {
  const nasdaq = await cached("nasdaq-screener.json", async () => {
    const res = await fetch("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true", { headers: BROWSER });
    if (!res.ok) throw new Error(`nasdaq screener HTTP ${res.status}`);
    return ((await res.json()) as { data: { rows: ListedRow[] } }).data.rows;
  });
  const types = await cached("finnhub-symbols.json", async () => {
    const res = await fetch(`https://finnhub.io/api/v1/stock/symbol?exchange=US&token=${process.env.FINNHUB_API_KEY}`);
    if (!res.ok) throw new Error(`finnhub symbols HTTP ${res.status}`);
    return ((await res.json()) as Array<{ symbol: string; type: string }>).map((s) => ({ symbol: s.symbol, type: s.type }));
  });
  const typeOf = new Map(types.map((t) => [t.symbol, t.type]));
  const out = new Map<string, Listing>();
  for (const r of nasdaq) {
    const symbol = r.symbol.trim().replace("/", ".");
    const marketCap = Number(r.marketCap);
    const price = Number(String(r.lastsale).replace(/[$,]/g, ""));
    if (!COMMON.has(typeOf.get(symbol) ?? "") || !(marketCap >= LISTING_CAP_FLOOR) || !(price > 0)) continue;
    if (!keep(r) && !focus.includes(symbol)) continue;
    out.set(symbol, { marketCap, price });
  }
  return out;
}

// ── Bars ─────────────────────────────────────────────────────────────────

async function dailyBars(symbols: string[], start: string, end: string): Promise<Map<string, DailyBar[]>> {
  const keyId = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_API_SECRET;
  if (!keyId || !secretKey) throw new Error("no Alpaca keys");
  const all = await cached(`bars-${start}-${end}-${symbols.length}.json`, async () => {
    const out: Record<string, DailyBar[]> = {};
    for (let k = 0; k < symbols.length; k += 100) {
      const batch = symbols.slice(k, k + 100);
      const url =
        `https://data.alpaca.markets/v2/stocks/bars?symbols=${encodeURIComponent(batch.join(","))}` +
        `&timeframe=1Day&start=${start}&end=${end}T23:59:59Z&limit=10000&adjustment=${BAR_ADJUSTMENT}&feed=${MARKET_DATA_FEED}`;
      const pages = await fetchAllBarPages(url, { headers: { "APCA-API-KEY-ID": keyId, "APCA-API-SECRET-KEY": secretKey } }, "market-replay");
      if (!pages) throw new Error(`Alpaca refused the bars for ${batch[0]}…`);
      for (const [s, bars] of Object.entries(pages.bySymbol)) {
        out[s] = bars.map((b: AlpacaBar) => ({ date: b.t.slice(0, 10), open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v }));
      }
      log(`bars ${Math.min(k + 100, symbols.length)}/${symbols.length}`);
    }
    return out;
  });
  return new Map(Object.entries(all).filter(([, b]) => b.length > 0));
}

// ── Filed statements ─────────────────────────────────────────────────────

async function statements(tickers: string[]): Promise<Map<string, ReportedPeriod[]>> {
  const out = new Map<string, ReportedPeriod[]>();
  let fetched = 0;
  for (const t of tickers) {
    const file = join(cache, "financials", `${t}.json`);
    if (existsSync(file)) {
      out.set(t, JSON.parse(readFileSync(file, "utf8")) as ReportedPeriod[]);
      continue;
    }
    const started = Date.now();
    const { periods, error } = await getReportedFinancials(t, "annual", 12);
    // A refusal is retried on the next run; "no filings" is an answer.
    if (error && !/no annual filings/.test(error)) log(`${t}: ${error}`);
    else writeFileSync(file, JSON.stringify(periods));
    out.set(t, periods);
    if (++fetched % 50 === 0) log(`statements ${fetched} fetched (${out.size}/${tickers.length})`);
    await sleep(Math.max(0, FINNHUB_SPACING_MS - (Date.now() - started)));
  }
  return out;
}

// ── The account, read-only ───────────────────────────────────────────────

interface AccountRows {
  account: { playbooks: unknown; playbooksSeededAt: Date | null; setupOverrides: unknown; triggers: unknown; autoStopOnBuy: boolean; autoStopPct: number };
  analysts: Map<string, { name: string; triggers: unknown; autoStopOnBuy: boolean | null; autoStopPct: number | null; setupIds: string[] }>;
  theses: Array<{ ticker: string; status: string; createdAt: string; setupId: string | null; retiredReason: string | null }>;
  positions: Array<{ symbol: string; status: string; openedAt: string; closedAt: string | null; avgCost: number; closePrice: number | null; environment: string; analyst: string }>;
}

async function readAccount(id: string, names: string[]): Promise<AccountRows> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("BEGIN READ ONLY");
    const account = (await db.query(`select playbooks, "playbooksSeededAt", "setupOverrides", triggers, "autoStopOnBuy", "autoStopPct" from "Account" where id = $1`, [id])).rows[0];
    if (!account) throw new Error(`no account ${id}`);
    const found = (await db.query(`select name, triggers, "autoStopOnBuy", "autoStopPct", "setupIds" from "AgentConfig" where "accountId" = $1`, [id])).rows;
    const missing = names.filter((n) => !found.some((a) => a.name === n));
    if (missing.length) throw new Error(`no analyst ${missing.map((n) => `"${n}"`).join(", ")} on the account`);
    const day = (col: string) => `to_char((${col} at time zone 'UTC') at time zone 'America/New_York', 'YYYY-MM-DD')`;
    const theses = (await db.query(`select ticker, status, ${day(`"createdAt"`)} as "createdAt", "setupId", "retiredReason" from "Thesis" where "accountId" = $1`, [id])).rows;
    const positions = (await db.query(`select p.symbol, p.status, ${day(`p."openedAt"`)} as "openedAt", ${day(`p."closedAt"`)} as "closedAt", p."avgCost", p."closePrice", p.environment, a.name as analyst from "Position" p join "AgentConfig" a on a.id = p."analystId" where p."accountId" = $1 and p.status in ('OPEN', 'CLOSED')`, [id])).rows;
    await db.query("COMMIT");
    return { account, analysts: new Map(found.map((a) => [a.name, a])), theses, positions };
  } finally {
    await db.end();
  }
}

/** The playbook as the account runs it: its list and numbers, its rules and the playbook's analyst's, and Stop when buying. */
function asTheAccountRunsIt(rows: AccountRows, id: SetupId): { setup: Setup; templates: ReturnType<typeof playbookTemplates>; rules: ReplayRules } {
  // Named on the command line, or else the analyst whose signature playbook it is (the first of its setups).
  const name = analystFor(id) ?? [...rows.analysts.values()].find((a) => a.setupIds[0] === id)?.name;
  const analyst = name ? rows.analysts.get(name) ?? null : null;
  return {
    setup: getSetup(id, parseSetupOverrides(rows.account.setupOverrides))!,
    templates: playbookTemplates(rows.account, id),
    rules: {
      name: analyst ? `the account and ${analyst.name}` : "the account",
      account: parseTriggersResilient(rows.account.triggers).triggers as Trigger[],
      analyst: analyst ? (parseTriggersResilient(analyst.triggers).triggers as Trigger[]) : [],
      autoStop: effectiveAutoStop(rows.account, analyst),
    },
  };
}

/** A stock's verdicts over a run, best first: passed on some morning, else failed on one, else had no numbers on every one. */
const VERDICT_RANK: Record<Verdict, number> = { passes: 2, fails: 1, "no numbers": 0 };

/**
 * The statements' test, cached per stock and day: filed by the day before, as a filing after the close isn't known that
 * morning. Given `seen`, each stock whose statements were read keeps its best verdict there, so the report counts the
 * stocks with no numbers apart from the ones that failed (expert review 1.0a-7).
 */
function qualityTest(quality: Map<string, ReportedPeriod[]> | null) {
  const on = new Map<string, ReturnType<typeof businessQuality>>();
  return (setup: Setup, seen?: Map<string, Verdict>) => (ticker: string, chart: PriceStructure, day: string, bars: DailyBar[]) => {
    if (!quality || !readsQuality(setup.id)) return belongs(setup, { chart, bars });
    const key = `${ticker} ${day}`;
    if (!on.has(key)) on.set(key, businessQuality(quality.get(ticker) ?? [], new Date(Date.parse(`${day}T00:00:00Z`) - DAY)));
    const v = verdict(setup, { chart, bars, quality: on.get(key) ?? null });
    if (seen && quality.has(ticker)) {
      const was = seen.get(ticker);
      if (was == null || VERDICT_RANK[v] > VERDICT_RANK[was]) seen.set(ticker, v);
    }
    return v === "passes";
  };
}

/** The statements' count for the report: how many of the stocks read passed, failed, or had no numbers, naming the last. */
function verdictWords(seen: Map<string, Verdict>): string {
  const of = (v: Verdict) => [...seen].filter(([, x]) => x === v).map(([t]) => t).sort();
  const none = of("no numbers");
  return (
    ` Of the ${seen.size} stocks whose statements were read (the ones a buy fired on with every stock passing), ${of("passes").length} passed the test on some morning, ${of("fails").length} failed it, and ${none.length} had no numbers: no year's return on capital could be worked out of their filings, or a year's free cash flow or net income isn't filed.` +
    ` Those are counted apart, not as failing, and not watched, as nothing says they belong${none.length ? `: ${none.slice(0, 40).join(", ")}${none.length > 40 ? ` and ${none.length - 40} more` : ""}` : ""}.`
  );
}

/** What the book did with the stock, by the pick's last day: held it over the pick, watched it, passed on it, or never had it. */
function bookMark(rows: AccountRows, ticker: string, boughtOn: string, until: string): BookMark {
  const held = rows.positions.filter((p) => p.symbol === ticker && p.openedAt <= until);
  const during = held.find((p) => p.closedAt == null || p.closedAt >= boughtOn);
  if (during) return { mark: "held", detail: `from ${during.openedAt}${during.closedAt ? ` to ${during.closedAt}` : ""}` };
  const theses = rows.theses.filter((t) => t.ticker === ticker && t.createdAt <= until);
  const watched = theses.find((t) => t.status !== "PASSED");
  if (held.length) return { mark: "held", detail: `earlier, to ${held.map((p) => p.closedAt).filter(Boolean).sort().at(-1)}` };
  if (watched) return { mark: "watched", detail: `since ${watched.createdAt}, ${watched.status.toLowerCase()} now${watched.setupId ? `, ${watched.setupId}` : ""}` };
  const passed = theses.find((t) => t.status === "PASSED");
  if (passed) return { mark: "passed", detail: passed.createdAt };
  return { mark: "never saw" };
}

// ── The run ──────────────────────────────────────────────────────────────

async function main() {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - WARMUP_DAYS * DAY).toISOString().slice(0, 10);
  const listed = await listings();
  log(`${listed.size} listed common stocks over a $${LISTING_CAP_FLOOR / 1e6}M cap today`);
  const bars = await dailyBars([...listed.keys(), "SPY"].sort(), start, to!);
  const spy = bars.get("SPY") ?? [];
  bars.delete("SPY");
  const days = spy.map((b) => b.date).filter((d) => d >= from! && d <= to!);
  log(`${bars.size} stocks with bars; ${days.length} trading days ${days[0]} to ${days.at(-1)}`);
  const before = spy.filter((b) => b.date < days[0]).at(-1)!;
  const last = spy.filter((b) => b.date <= days.at(-1)!).at(-1)!;
  const market = `SPY moved ${(((last.close - before.close) / before.close) * 100).toFixed(1)}% over the range (${before.date} close to ${last.date} close).`;

  const rows = accountId ? await readAccount(accountId, analystNames) : null;
  const inUniverse = (t: string, i: number) => liquidOn(bars.get(t)!, i, listed.get(t)!);

  for (const id of playbooks as SetupId[]) {
    const catalog = getSetup(id)!;
    // The statements a test reads are fetched for the stocks a buy fires on when every stock passes it.
    let quality: Map<string, ReportedPeriod[]> | null = null;
    if (readsQuality(id)) {
      const wide = replayMarket({ setup: catalog, templates: catalog.triggers, days, bars, spy, inUniverse, belongs: () => true });
      const tickers = [...new Set([...wide.picks.map((p) => p.ticker), ...wide.refused.map((r) => r.ticker)])].sort();
      log(`${id}: statements for ${tickers.length} stocks a buy fired on`);
      quality = await statements(tickers);
    }
    const test = qualityTest(quality);

    const seen = new Map<string, Verdict>();
    const alone = replayMarket({ setup: catalog, templates: catalog.triggers, days, bars, spy, inUniverse, belongs: test(catalog, seen) });
    // The same with each day's high taken before its low: what the assumed order is worth.
    const highFirst = replayMarket({ setup: catalog, templates: catalog.triggers, days, bars, spy, inUniverse, belongs: test(catalog), path: "HIGH_FIRST" });
    log(`${id}: ${alone.picks.length} picks as the catalog writes it`);

    let ruled: { result: ReplayResult; rules: ReplayRules; setup: Setup } | null = null;
    if (rows) {
      const { setup, templates, rules } = asTheAccountRunsIt(rows, id);
      ruled = { result: replayMarket({ setup, templates, days, bars, spy, inUniverse, belongs: test(setup), rules }), rules, setup };
      log(`${id}: ${ruled.result.picks.length} picks as ${rules.name} runs it`);
    }

    const book = (r: ReplayResult) => {
      if (!rows) return undefined;
      const m = new Map<string, BookMark>();
      for (const p of [...bestTen(r.picks), ...r.picks]) if (!m.has(p.ticker)) m.set(p.ticker, bookMark(rows, p.ticker, p.boughtOn, p.soldOn ?? to!));
      return m;
    };
    const file = join(outDir, `${days[0]}_${days.at(-1)}_${id}.md`);
    writeFileSync(file, render(id, catalog, alone, highFirst, ruled, days, market, book(alone), ruled ? book(ruled.result) : undefined, quality ? seen : undefined));
    writeFileSync(join(cache, `${id}-${days[0]}_${days.at(-1)}.json`), JSON.stringify({ alone, ruled: ruled?.result ?? null }));
    log(`wrote ${file}`);
  }
}

function render(id: SetupId, setup: Setup, alone: ReplayResult, highFirst: ReplayResult, ruled: { result: ReplayResult; rules: ReplayRules; setup: Setup } | null, days: string[], market: string, bookAlone?: Map<string, BookMark>, bookRuled?: Map<string, BookMark>, seen?: Map<string, Verdict>): string {
  const lines = belongsLines(setup);
  const refs = playbookRefs(setup.triggers);
  const rules = ruled?.rules;
  return [
    `# Market replay: ${setup.words.name} (${id}), ${days[0]} to ${days.at(-1)}`,
    "",
    `What the playbook would have bought on the whole market over ${days.length} trading days, and how each buy ended, from what was known each day. Made by \`scripts/market-replay.ts\` (no model calls). Every pick is listed, not only the winners.`,
    "",
    "## How it was run",
    "",
    `- **Universe:** ${UNIVERSE_WORDS}. Today's market cap is scaled by the price then; a stock delisted since (bought out, gone bust) is not in today's listings and so not replayed.`,
    `- **Who belongs**, checked each morning a stock isn't watched or held, and again at the watch's review clock: ${lines.checked.length ? lines.checked.map((l) => `"${l}"`).join("; ") : "none of its lines can be decided by numbers, so every stock in the universe is watched"}.${lines.notChecked.length ? ` Not checked (judgment): ${lines.notChecked.map((l) => `"${l}"`).join("; ")}.` : ""}${readsQuality(id) ? " The statements are Finnhub's filed annual reports, read as the Writer's quality numbers read them (`businessQuality`), filed by the day before; five filed years are required." : ""}${seen ? verdictWords(seen) : ""}`,
    `- **The playbook's triggers**, priced from the chart through the last session the way \`pricedTemplate\` prices them:`,
    ...refs.map((r) => `  - ${r.ref} · ${templateSentence(r.template)} (${r.template.writtenOn === "WATCH" ? "on the watch" : r.template.writtenOn === "PROPOSAL" ? "with the buy" : "at the fill"})`),
    `- **Each day** is walked as the five-minute check sees it, in the order worse for a long: the open, down to the low, up to the high, to the close, then the 16:20 close pass. A trigger fires when it becomes true and not again until a close finds it false (\`shouldFire\`). Volume so far isn't in a daily bar, so a volume condition is read only at the close pass, on the day's volume; a breakout's buy can fire there and nowhere earlier.`,
    `- **A buy** fills where its trigger first held. Its stop is the playbook's line, never wider than the analyst's widest stop (\`playbookFloor\`); one at the widest is marked ² in the table. A buy with no stop the rules allow at all is refused, as place_trade refuses it. Every sale, trim and add a trigger fires is taken at the price it first held; a review is counted and changes nothing (no agent is asked). Approval is assumed.`,
    `- **Not modelled:** a model's judgment (reviews, the Writer's choice, the run after the buy tailoring the holding triggers), news, earnings and filings triggers (no data here, so they never fire), portfolio limits and sizing. One buy per stock at a time; a stock can be bought again after it is sold.`,
    "",
    "## Base rates",
    "",
    `${market} A return is on the dollars put in, the shares still held marked at the range's last close.`,
    "",
    "**The playbook as the catalog writes it** (its own triggers, no inherited rules):",
    "",
    ...ratesTable(baseRates(alone.picks)),
    "",
    `With each day's high taken before its low instead: ${(() => {
      const r = baseRates(highFirst.picks);
      return `${r.picks} picks, ${r.winRate ?? "—"}% of the sold ones up, average per sold pick ${r.expectancy ?? "—"}%, all picks' median ${r.allMedian ?? "—"}%`;
    })()}. A daily bar doesn't say which came first; the two runs show what that assumption is worth.`,
    "",
    ...(ruled
      ? [
          `**As ${rules!.name} runs it** (the account's playbook list and numbers, the inherited rules${rules!.autoStop?.on ? `, and Stop when buying at ${rules!.autoStop.pct}%` : ""}):`,
          "",
          ...ratesTable(baseRates(ruled.result.picks)),
          "",
        ]
      : []),
    `${alone.picks.filter((p) => p.firstDay).length} of the ${alone.picks.length} picks were bought on the first day: the watch was written that morning and a buy trigger was already true, which fires at once. Without them: ${(() => {
      const r = baseRates(alone.picks.filter((p) => !p.firstDay));
      return `${r.picks} picks, ${r.winRate ?? "—"}% of the sold ones up, average per sold pick ${r.expectancy ?? "—"}%, all picks' median ${r.allMedian ?? "—"}%`;
    })()}.`,
    "",
    "### How the picks ended",
    "",
    "The playbook alone:",
    "",
    ...endingsTable(alone.picks),
    "",
    ...(ruled ? [`As ${rules!.name} runs it:`, "", ...endingsTable(ruled.result.picks), ""] : []),
    "### Counts",
    "",
    ...countsLines(alone),
    "",
    "## The best ten it caught",
    "",
    `Each stock's best pick, marked with what ${accountId ? "the account's book" : "our book"} did with it by the pick's last day (\`Thesis\`, \`Position\`).`,
    "",
    "The playbook alone:",
    "",
    ...bestTenTable(alone.picks, bookAlone),
    "",
    ...(ruled ? [`As ${rules!.name} runs it:`, "", ...bestTenTable(ruled.result.picks, bookRuled), ""] : []),
    "## Every pick (the playbook alone)",
    "",
    "¹ bought on the range's first day. ² a stop at the analyst's widest, where the playbook's line was deeper or couldn't be read.",
    "",
    ...picksTable(alone.picks, bookAlone),
    "",
  ].join("\n");
}

// ── The MU and NVDA test (--peers) ───────────────────────────────────────

interface Moment {
  name: string;
  from: string;
  to: string;
}

/** The three moments the test asks about, fixed before the run: 2023, April to July 2026, and the range's last 20 sessions. */
function momentsOf(days: string[]): Moment[] {
  return [
    { name: "Early (2023)", from: "2023-01-03", to: "2023-12-29" },
    { name: "Mid-run (Apr–Jul 2026)", from: "2026-04-01", to: "2026-07-31" },
    { name: "The dip (last 20 sessions)", from: days.at(-20)!, to: days.at(-1)! },
  ];
}

const pct = (x: number | null | undefined) => (x == null ? "—" : `${x > 0 ? "+" : ""}${x.toFixed(1)}%`);
const usd = (x: number) => `$${x.toFixed(2)}`;

/** A stock's move over a window: last close before it to its last close. */
function moveOver(bars: DailyBar[], w: Moment): number | null {
  const before = bars.filter((b) => b.date < w.from).at(-1);
  const end = bars.filter((b) => b.date <= w.to).at(-1);
  return before && end ? ((end.close - before.close) / before.close) * 100 : null;
}

/** What one run did with a stock inside a window, in a few words. */
function inWindow(r: ReplayResult, ticker: string, w: Moment, end: string, checked: Map<string, { days: number; passed: number; noNumbers: number }>): string {
  const picks = r.picks.filter((p) => p.ticker === ticker && p.boughtOn <= w.to && (p.soldOn ?? end) >= w.from);
  if (picks.length > 2) {
    // Many round trips: what they came to, compounded.
    const done = picks.filter((p) => p.soldOn && p.soldOn <= w.to);
    const total = (done.reduce((m, p) => m * (1 + p.returnPct / 100), 1) - 1) * 100;
    const open = picks.find((p) => !p.soldOn || p.soldOn > w.to);
    return `${picks.length} picks, ${done.filter((p) => p.returnPct > 0).length} of ${done.length} sold up, ${pct(total)} compounded${open ? `; one held at the window's end from ${open.boughtOn}` : ""}`;
  }
  if (picks.length) {
    return picks
      .map((p) => {
        const parts: string[] = [];
        parts.push(p.boughtOn >= w.from ? `bought ${p.boughtOn} ${usd(p.buyPrice)}` : `held from ${p.boughtOn}`);
        const adds = p.fills.filter((f) => f.action === "ADD" && f.day >= w.from && f.day <= w.to).length;
        const trims = p.fills.filter((f) => f.action === "TRIM" && f.day >= w.from && f.day <= w.to).length;
        if (adds) parts.push(`${adds} add${adds > 1 ? "s" : ""}`);
        if (trims) parts.push(`${trims} trim${trims > 1 ? "s" : ""}`);
        if (p.soldOn && p.soldOn <= w.to) parts.push(`sold ${p.soldOn} ${pct(p.returnPct)} (${p.endedKind})`);
        else parts.push(p.soldOn ? `held through, sold ${p.soldOn} ${pct(p.returnPct)}` : `still held, ${pct(p.returnPct)}`);
        return parts.join(", ");
      })
      .join("; ");
  }
  const spells = r.watches.filter((x) => x.ticker === ticker && x.from <= w.to && (x.to ?? end) >= w.from);
  if (spells.length) return `watched (${spells.length} spell${spells.length > 1 ? "s" : ""}), no buy fired`;
  const c = checked.get(`${ticker} ${w.from}`);
  return c ? `not watched: passed its test ${c.passed} of ${c.days} mornings checked${c.noNumbers ? `, no numbers on ${c.noNumbers}` : ""}` : "not watched: outside the floors";
}

/** A pick in one line: the buy, each add and trim, how it ended. */
function pickLine(p: Pick): string {
  const steps = p.fills.slice(1).map((f) => `${f.action.toLowerCase()} ${f.day} ${usd(f.price)}`);
  const ended = p.soldOn ? `sold ${p.soldOn} on ${p.endedKind}` : "still held";
  return `bought ${p.boughtOn} ${usd(p.buyPrice)} (${p.buyTrigger}), floor ${usd(p.floor.price)}${steps.length ? `; ${steps.join("; ")}` : ""}; ${ended}: **${pct(p.returnPct)}** in ${p.sessions} sessions`;
}

/** Where a pick's return ranks among every peer pick of the same run: the share of them it beat. */
const beat = (p: Pick, all: Pick[]) => Math.round((all.filter((q) => q.returnPct < p.returnPct).length / Math.max(1, all.length - 1)) * 100);

async function peersMain() {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - WARMUP_DAYS * DAY).toISOString().slice(0, 10);
  const listed = await listings(isPeer);
  log(`${listed.size} peers over a $${LISTING_CAP_FLOOR / 1e6}M cap today`);
  const bars = await dailyBars([...listed.keys(), "SPY"].sort(), start, to!);
  const spy = bars.get("SPY") ?? [];
  bars.delete("SPY");
  const days = spy.map((b) => b.date).filter((d) => d >= from! && d <= to!);
  const end = days.at(-1)!;
  const moments = momentsOf(days);
  log(`${bars.size} peers with bars; ${days.length} trading days ${days[0]} to ${end}`);
  const rows = accountId ? await readAccount(accountId, analystNames) : null;
  const inUniverse = (t: string, i: number) => liquidOn(bars.get(t)!, i, listed.get(t)!);
  const quality = playbooks.some((p) => readsQuality(p as SetupId)) ? await statements([...bars.keys()].sort()) : null;
  const test = qualityTest(quality);

  type Run = { id: SetupId; variant: "alone" | "ruled"; name: string; result: ReplayResult; checked: Map<string, { days: number; passed: number; noNumbers: number }> };
  const runs: Run[] = [];
  for (const id of playbooks as SetupId[]) {
    const variants: Array<{ variant: Run["variant"]; setup: Setup; templates: Setup["triggers"]; rules?: ReplayRules }> = [{ variant: "alone", setup: getSetup(id)!, templates: getSetup(id)!.triggers }];
    if (rows) variants.push({ variant: "ruled", ...asTheAccountRunsIt(rows, id) });
    for (const v of variants) {
      // The focus stocks' test results, per window, so a window with no watch says why.
      const checked = new Map<string, { days: number; passed: number; noNumbers: number }>();
      // This morning's verdict alone: the map is emptied after each call.
      const morning = new Map<string, Verdict>();
      const inner = test(v.setup, morning);
      const tally = (ticker: string, chart: PriceStructure, day: string, bars: DailyBar[]) => {
        const ok = inner(ticker, chart, day, bars);
        const unknown = morning.get(ticker) === "no numbers";
        morning.clear();
        if (focus.includes(ticker)) {
          for (const w of moments.filter((m) => day >= m.from && day <= m.to)) {
            const c = checked.get(`${ticker} ${w.from}`) ?? { days: 0, passed: 0, noNumbers: 0 };
            c.days++;
            if (ok) c.passed++;
            if (unknown) c.noNumbers++;
            checked.set(`${ticker} ${w.from}`, c);
          }
        }
        return ok;
      };
      const result = replayMarket({ setup: v.setup, templates: v.templates, days, bars, spy, inUniverse, belongs: tally, rules: v.rules });
      runs.push({ id, variant: v.variant, name: v.variant === "alone" ? "as the catalog writes it" : `as ${v.rules!.name} runs it`, result, checked });
      log(`${id} ${v.variant}: ${result.picks.length} picks`);
    }
  }

  const csv = [
    "playbook,variant,ticker,bought_on,buy_price,buy_trigger,floor,adds,trims,sold_on,ended_kind,ended_from,return_pct,sessions,first_day",
    ...runs.flatMap((r) =>
      r.result.picks.map((p) =>
        [r.id, r.variant, p.ticker, p.boughtOn, p.buyPrice, JSON.stringify(p.buyTrigger), p.floor.price, p.fills.filter((f) => f.action === "ADD").length, p.fills.filter((f) => f.action === "TRIM").length, p.soldOn ?? "", JSON.stringify(p.endedKind), p.endedFrom ?? "", p.returnPct.toFixed(2), p.sessions, p.firstDay].join(","),
      ),
    ),
  ].join("\n");
  const stem = `peers_${focus.join("_")}_${days[0]}_${end}`;
  writeFileSync(join(outDir, `${stem}_picks.csv`), csv + "\n");
  writeFileSync(join(outDir, `${stem}.md`), renderPeers(runs, rows, bars, days, moments, listed));
  log(`wrote ${join(outDir, stem)}.md and _picks.csv`);
}

function renderPeers(
  runs: Array<{ id: SetupId; variant: "alone" | "ruled"; name: string; result: ReplayResult; checked: Map<string, { days: number; passed: number; noNumbers: number }> }>,
  rows: AccountRows | null,
  bars: Map<string, DailyBar[]>,
  days: string[],
  moments: Moment[],
  listed: Map<string, Listing>,
): string {
  const end = days.at(-1)!;
  const out: string[] = [
    `# The ${focus.join(" and ")} test: every playbook on the chip and AI-hardware peers, ${days[0]} to ${end}`,
    "",
    `Would any playbook have bought ${focus.join(" or ")}, and sold well, early (2023), mid-run (April to July 2026) and in today's dip? Every playbook with a buy of its own runs daily over ${days.length} sessions on a peer set chosen by industry, not by outcome, so a ${focus[0]} result can be judged against everything else the same rules would have bought. Made by \`scripts/market-replay.ts --peers\` (no model calls).`,
    "",
    "## How it was run",
    "",
    `- **Peers:** ${PEER_WORDS}, with a market cap of at least $${MIN_MARKET_CAP / 1e9}B and an average dollar volume of at least $${MIN_DOLLAR_VOLUME / 1e6}M over the last ${DOLLAR_VOLUME_SESSIONS} sessions, both as of the session before each day. ${listed.size} listed today; ${bars.size} have bars. Foreign companies' US shares (TSM, ASML, ARM) are not common stock and are left out, as are stocks delisted since 2023. Today's cap is scaled by the price then, which overstates a company that has since issued many shares.`,
    `- **The moments:** ${moments.map((m) => `${m.name} = ${m.from} to ${m.to}`).join("; ")}.`,
    `- **Each playbook** runs as in the market replay (who-belongs where numbers decide it, its triggers priced from the chart, each day walked open, low, high, close and the close pass), twice: as the catalog writes it, and as the account runs it (its playbook list and numbers, its rules, the rules of the analyst whose signature playbook it is, and Stop when buying). Approval is assumed; reviews change nothing.`,
    `- **Not replayed:** ${NOT_REPLAYABLE.map((s) => `${s.id} ("${s.words.qualifies[0]}")`).join("; ")}. Their test reads a report day or a decision date, which the whole market has no dated list of here; the case set carries them for its drift and event cases (lib/market-replay/cases.ts, g-case-events).`,
    "",
  ];

  // The book.
  if (rows) {
    out.push("## What our book did", "");
    for (const t of focus) {
      const theses = rows.theses.filter((x) => x.ticker === t).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const count = <K extends string>(xs: K[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<K, number>())].sort((a, b) => b[1] - a[1]);
      const months = count(theses.map((x) => x.createdAt.slice(0, 7) as string)).sort((a, b) => a[0].localeCompare(b[0]));
      out.push(
        `**${t}:** ${theses.length} theses${theses.length ? `, the first ${theses[0].createdAt}, the last ${theses.at(-1)!.createdAt}` : ""}.`,
        "",
        ...(theses.length
          ? [
              `- By month written: ${months.map(([m, n]) => `${m} ${n}`).join(", ")}.`,
              `- Status now: ${count(theses.map((x) => x.status)).map(([s, n]) => `${s.toLowerCase()} ${n}`).join(", ")}.`,
              `- Playbook: ${count(theses.map((x) => x.setupId ?? "none")).map(([s, n]) => `${s} ${n}`).join(", ")}.`,
              `- Why retired (the most common): ${count(theses.filter((x) => x.retiredReason).map((x) => x.retiredReason!)).slice(0, 5).map(([s, n]) => `${s} ${n}`).join("; ") || "none recorded"}.`,
            ]
          : []),
        ...rows.positions.filter((p) => p.symbol === t).sort((a, b) => a.openedAt.localeCompare(b.openedAt)).map((p) => `- ${p.environment.toLowerCase()}, ${p.analyst}: held from ${p.openedAt} at ${usd(p.avgCost)}${p.closedAt ? ` to ${p.closedAt}${p.closePrice ? ` at ${usd(p.closePrice)}` : ""}` : ", still open"}.`),
        "",
      );
    }
  }

  // Each focus stock.
  for (const t of focus) {
    const b = bars.get(t) ?? [];
    out.push(`## ${t}`, "", `${t} moved ${moments.map((m) => `${pct(moveOver(b, m))} in ${m.name.toLowerCase()}`).join(", ")}.`, "");
    out.push("### At the three moments", "", `| Playbook | Run | ${moments.map((m) => m.name).join(" | ")} |`, `|---|---|${moments.map(() => "---").join("|")}|`);
    for (const r of runs) out.push(`| ${r.id} | ${r.variant === "alone" ? "catalog" : "account"} | ${moments.map((m) => inWindow(r.result, t, m, end, r.checked)).join(" | ")} |`);
    out.push("", "### Every pick, start to end", "");
    for (const r of runs) {
      const picks = r.result.picks.filter((p) => p.ticker === t);
      const spells = r.result.watches.filter((w) => w.ticker === t);
      const ended = (k: string) => spells.filter((s) => s.ended === k).length;
      out.push(
        `**${r.id}, ${r.name}:** watched ${spells.length} time${spells.length === 1 ? "" : "s"} (${ended("bought")} ended in a buy, ${ended("stopped watching")} by Stop watching, ${ended("failed its test at a review")} failing its test at a review${spells.some((s) => s.to == null) ? ", one still open" : ""}); ${picks.length} pick${picks.length === 1 ? "" : "s"}.`,
        ...picks.map((p) => `- ${pickLine(p)}; better than ${beat(p, r.result.picks)}% of this run's ${r.result.picks.length} peer picks.`),
        "",
      );
    }
  }

  // The peers.
  out.push("## The peers: what the same rules bought", "", "Every pick is in the CSV beside this file. Sold picks only in the win rate and averages; the all-picks median marks the ones still held at the last close.", "");
  out.push("| Playbook | Run | Picks | Still held | Sold ones up | Avg win | Avg loss | Avg per sold pick | All picks' average | All picks' median | Median hold |", "|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of runs) {
    const x = baseRates(r.result.picks);
    out.push(`| ${r.id} | ${r.variant === "alone" ? "catalog" : "account"} | ${x.picks} | ${x.open} | ${x.winRate ?? "—"}% | ${pct(x.avgWin)} | ${pct(x.avgLoss)} | ${pct(x.expectancy)} | ${pct(x.allAverage)} | ${pct(x.allMedian)} | ${x.medianSessions ?? "—"} |`);
  }
  out.push("");
  for (const r of runs.filter((r) => r.result.picks.length)) {
    const sorted = [...r.result.picks].sort((a, b) => b.returnPct - a.returnPct);
    out.push(
      `**${r.id}, ${r.name}:** the best five and the worst five.`,
      "",
      ...sorted.slice(0, 5).map((p) => `- ${p.ticker}: ${pickLine(p)}`),
      ...(sorted.length > 5 ? ["- …", ...sorted.slice(-5).map((p) => `- ${p.ticker}: ${pickLine(p)}`)] : []),
      "",
    );
  }
  return out.join("\n");
}

(peersMode ? peersMain() : main()).catch((err) => {
  console.error(err);
  process.exit(1);
});
