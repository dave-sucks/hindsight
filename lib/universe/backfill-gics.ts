/**
 * backfill-gics: fills `StockInfo.gicsSubIndustry` for the stocks the app
 * knows. An S&P 500 member's pick is its official sub-industry from the
 * index's published table (`sp500-gics.ts`), with the model's pick only as
 * a logged check; any other stock's is the model's pick from the 163
 * (`classify.ts`), checked by a second model and the hints. Shared by
 * the one-off script (`scripts/backfill-gics.ts`, every stock, a dry-run file
 * read before anything is written) and the quarterly sweep (stocks still
 * empty). The owner's pick is never touched. Expert review 1.14-8.
 */
import { prisma } from "@/lib/prisma";
import { finnhub } from "@/lib/agent/research-helpers";
import { normalizeExchange } from "@/lib/actions/stock-info";
import { loadCompanyList, loadCompanySic } from "@/lib/market-data/sec-filings";
import { gicsPlace, isGicsSubIndustry } from "@/lib/universe/gics";
import { loadSpdrHoldings, type SpdrHolding } from "@/lib/universe/spdr-holdings";
import { loadSp500Gics, SP500_TABLE_SOURCE, type Sp500Gics } from "@/lib/universe/sp500-gics";
import { classifyBatch, finnhubSector, CLASSIFY_MODEL, SECOND_OPINION_MODEL, type ClassifyInput, type ClassifyPick } from "@/lib/universe/classify";

export interface StockToClassify extends ClassifyInput {
  exchange: string | null;
  /** The code saved today, and who set it. */
  current: string | null;
  currentSetBy: "AGENT" | "OWNER" | null;
  /** Where the ticker came from: a stock record, a thesis, a position, the S&P 500. */
  sources: string[];
  /** No Finnhub profile and no SEC code: a fund or a delisted name, left empty. */
  noCompanyData: boolean;
  /** Its official sub-industry when it is an S&P 500 member the published table names. */
  tableCode: string | null;
}

export interface PickRow {
  ticker: string;
  companyName: string;
  exchange: string | null;
  sources: string[];
  code: string | null;
  /** Where the pick came from: the S&P 500 table, a model, the owner, a reviewer; null when there is none. */
  source: string | null;
  sector: string | null;
  industry: string | null;
  subIndustry: string | null;
  confidence: string | null;
  /** The second model's pick, where it differs. */
  secondOpinion: string | null;
  /** For a pick from the S&P 500 table: the model's pick where it differs (a check, logged, never a flag). */
  modelDisagrees: string | null;
  finnhubIndustry: string | null;
  finnhubSector: string | null;
  sic: string | null;
  spdrSector: string | null;
  current: string | null;
  currentSetBy: string | null;
  /** Why this row needs a reader's eye: the sector differs from Finnhub's or the SPDR's, the model was unsure, or there was nothing to classify. */
  flags: string[];
}

/** Every ticker the app knows: each stock record, thesis and position, plus (optionally) the S&P 500 from the SPDR files. */
export async function gatherTickers(opts: { sp500: boolean; only?: string[]; emptyOnly?: boolean }) {
  // Reads only: one read-only transaction.
  const [infos, theses, positions] = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    return Promise.all([
      tx.stockInfo.findMany({ select: { ticker: true, companyName: true, exchange: true, gicsSubIndustry: true, gicsSetBy: true } }),
      tx.thesis.findMany({ select: { ticker: true }, distinct: ["ticker"] }),
      tx.position.findMany({ select: { symbol: true }, distinct: ["symbol"] }),
    ]);
  });
  const [spdr, sp500] = await Promise.all([
    opts.sp500 ? loadSpdrHoldings() : Promise.resolve({ holdings: [] as SpdrHolding[], failed: [] as string[] }),
    // Read for every run, the one-stock first sight included: a new stock may be an S&P 500 member.
    loadSp500Gics(),
  ]);
  const sources = new Map<string, Set<string>>();
  const add = (t: string, src: string) => {
    const T = t.toUpperCase().trim();
    if (!T) return;
    if (!sources.has(T)) sources.set(T, new Set());
    sources.get(T)!.add(src);
  };
  infos.forEach((r) => add(r.ticker, "stock record"));
  theses.forEach((r) => add(r.ticker, "thesis"));
  positions.forEach((r) => add(r.symbol, "position"));
  spdr.holdings.forEach((h) => add(h.ticker, "S&P 500"));
  const infoBy = new Map(infos.map((r) => [r.ticker.toUpperCase(), r]));
  const spdrBy = new Map(spdr.holdings.map((h) => [h.ticker, h]));
  let tickers = [...sources.keys()].sort();
  if (opts.only?.length) tickers = tickers.filter((t) => opts.only!.includes(t));
  if (opts.emptyOnly) tickers = tickers.filter((t) => !isGicsSubIndustry(infoBy.get(t)?.gicsSubIndustry));
  return { tickers, sources, infoBy, spdrBy, spdrFailed: spdr.failed, sp500Table: sp500.table as Sp500Gics | null, sp500Problem: sp500.problem };
}

/** Between two profile reads: under Finnhub's 60 a minute with room for the app sharing the key. */
const PROFILE_GAP_MS = 1_300;
const PROFILE_TRIES = 5;

/** Finnhub's profile, paced, waiting out its rate limit rather than losing the hint. */
async function profileOf(T: string, log: (msg: string) => void) {
  for (let attempt = 1; attempt <= PROFILE_TRIES; attempt++) {
    await new Promise((r) => setTimeout(r, PROFILE_GAP_MS));
    const got = await finnhub(`/stock/profile2?symbol=${encodeURIComponent(T)}`).catch((e) => ({ data: null, error: String(e) }));
    if (!got.error || !/429|rate limit/i.test(got.error)) return (got.data ?? {}) as { name?: string; finnhubIndustry?: string; exchange?: string };
    log(`${T}: Finnhub rate limited, waiting ${15 * attempt}s (try ${attempt}/${PROFILE_TRIES})`);
    await new Promise((r) => setTimeout(r, 15_000 * attempt));
  }
  log(`${T}: Finnhub's profile not read after ${PROFILE_TRIES} tries`);
  return {};
}

/** The hints for each ticker: Finnhub's profile (name, word, exchange), the SEC's code, the S&P 500 table's sub-industry. */
export async function gatherHints(
  g: Awaited<ReturnType<typeof gatherTickers>>,
  log: (msg: string) => void = () => {},
): Promise<StockToClassify[]> {
  const sec = await loadCompanyList().catch(() => null);
  const out: StockToClassify[] = [];
  for (const [i, T] of g.tickers.entries()) {
    const info = g.infoBy.get(T);
    const spdr = g.spdrBy.get(T);
    const profile = await profileOf(T, log);
    let sic: string | null = null;
    const cik = sec?.byTicker.get(T)?.cik ?? sec?.byTicker.get(T.replace(".", "-"))?.cik;
    if (cik) {
      const got = await loadCompanySic(cik).catch(() => null);
      if (got) sic = `${got.sic} ${got.description}`.trim();
      await new Promise((r) => setTimeout(r, 120)); // SEC asks for under 10 a second
    }
    const companyName = profile.name || info?.companyName || spdr?.name || T;
    out.push({
      ticker: T,
      companyName,
      exchange: normalizeExchange(profile.exchange) ?? info?.exchange ?? null,
      finnhubIndustry: profile.finnhubIndustry || null,
      sic,
      spdrSector: spdr?.sector ?? null,
      current: info?.gicsSubIndustry ?? null,
      currentSetBy: info?.gicsSetBy ?? null,
      sources: [...(g.sources.get(T) ?? [])],
      noCompanyData: !profile.name && !sic && !spdr,
      tableCode: g.sp500Table?.byTicker.get(T) ?? null,
    });
    if ((i + 1) % 50 === 0) log(`hints ${i + 1}/${g.tickers.length}`);
  }
  return out;
}

async function picksFrom(todo: StockToClassify[], model: string, size: number, log?: (msg: string) => void) {
  const picks = new Map<string, { code: string; confidence: string }>();
  for (let i = 0; i < todo.length; i += size) {
    const batch = todo.slice(i, i + size);
    let got: ClassifyPick[] = await classifyBatch(batch, model).catch((e) => {
      log?.(`${model} batch ${i / size + 1} failed: ${e instanceof Error ? e.message : e}`);
      return [];
    });
    const missed = batch.filter((b) => !got.some((p) => p.ticker === b.ticker));
    if (missed.length) got = got.concat(await classifyBatch(missed, model).catch(() => []));
    for (const p of got) picks.set(p.ticker, { code: p.code, confidence: p.confidence });
    log?.(`${model}: ${Math.min(i + size, todo.length)}/${todo.length}`);
  }
  return picks;
}

/**
 * Each stock's pick. An S&P 500 member the table names takes the table's
 * sub-industry, sure, and the model's pick is only a check (`modelDisagrees`);
 * any other stock takes the main model's pick, checked against a second
 * model's and the hints. The owner's picks and stocks with nothing to
 * classify are skipped.
 */
export async function pickAll(
  stocks: StockToClassify[],
  opts: { batchSize?: number; model?: string; secondModel?: string | null; log?: (msg: string) => void } = {},
): Promise<PickRow[]> {
  const size = opts.batchSize ?? 20;
  const model = opts.model ?? CLASSIFY_MODEL;
  const todo = stocks.filter((s) => s.currentSetBy !== "OWNER" && (!s.noCompanyData || s.tableCode));
  const second = opts.secondModel === undefined ? SECOND_OPINION_MODEL : opts.secondModel;
  const [picks, seconds] = await Promise.all([
    picksFrom(todo, model, size, opts.log),
    // The second model checks the model's own picks; a table pick needs none.
    second ? picksFrom(todo.filter((s) => !s.tableCode), second, size, opts.log) : Promise.resolve(new Map<string, { code: string; confidence: string }>()),
  ]);
  return stocks.map((s) => {
    const owner = s.currentSetBy === "OWNER";
    const table = !owner && isGicsSubIndustry(s.tableCode);
    const modelPick = picks.get(s.ticker) ?? null;
    const pick = owner ? { code: s.current!, confidence: "owner" } : table ? { code: s.tableCode!, confidence: "sure" } : modelPick;
    const place = gicsPlace(pick?.code);
    const fSector = finnhubSector(s.finnhubIndustry);
    const flags: string[] = [];
    if (owner) flags.push("set by the owner: kept");
    else if (s.noCompanyData && !table) flags.push("no company data (a fund or a delisted name): left empty");
    else if (!place) flags.push("no pick");
    if (place && !owner && !table) {
      if (s.spdrSector && s.spdrSector !== place.sector.name) flags.push(`SPDR says ${s.spdrSector}`);
      if (s.finnhubIndustry && !fSector) flags.push(`Finnhub's "${s.finnhubIndustry}" maps to no sector`);
      else if (fSector && fSector !== place.sector.name) flags.push(`Finnhub's "${s.finnhubIndustry}" reads as ${fSector}`);
      if (pick?.confidence === "unsure") flags.push("model unsure");
      const other = seconds.get(s.ticker);
      if (other && other.code !== pick!.code) flags.push(`second model: ${gicsPlace(other.code)?.subIndustry.name ?? other.code}`);
      if (s.current && s.current !== pick!.code) flags.push(`changes the saved ${s.current}`);
    }
    return {
      ticker: s.ticker,
      companyName: s.companyName,
      exchange: s.exchange,
      sources: s.sources,
      code: place ? pick!.code : null,
      source: !place ? null : owner ? "the owner" : table ? SP500_TABLE_SOURCE : `model ${model}`,
      sector: place?.sector.name ?? null,
      industry: place?.industry.name ?? null,
      subIndustry: place?.subIndustry.name ?? null,
      confidence: pick?.confidence ?? null,
      secondOpinion: (() => {
        const other = seconds.get(s.ticker);
        return other && pick && other.code !== pick.code ? other.code : null;
      })(),
      modelDisagrees: table && modelPick && modelPick.code !== s.tableCode ? modelPick.code : null,
      finnhubIndustry: s.finnhubIndustry ?? null,
      finnhubSector: fSector,
      sic: s.sic ?? null,
      spdrSector: s.spdrSector ?? null,
      current: s.current,
      currentSetBy: s.currentSetBy,
      flags,
    };
  });
}

/**
 * A pick that is saved: a code with no flag. An S&P 500 member's pick from
 * the table is always sure; a model's pick is sure when no second model or
 * hint disagrees and the model didn't say unsure. First sight, the quarterly
 * sweep and the one-off backfill's write all save only these; a flagged
 * stock stays empty for the research agent's save or the owner's pick.
 */
export function isSurePick(r: Pick<PickRow, "code" | "flags">): boolean {
  return !!r.code && r.flags.length === 0;
}

/**
 * Saves each pick as the agent's, never over the owner's. A stock with no
 * record gets one, with its name and exchange. Returns what it wrote.
 */

export async function writePicks(rows: Pick<PickRow, "ticker" | "code" | "companyName" | "exchange">[]) {
  let written = 0;
  let skippedOwner = 0;
  for (const r of rows) {
    if (!isGicsSubIndustry(r.code)) continue;
    const existing = await prisma.stockInfo.findUnique({ where: { ticker: r.ticker }, select: { gicsSetBy: true } });
    if (existing?.gicsSetBy === "OWNER") {
      skippedOwner++;
      continue;
    }
    await prisma.stockInfo.upsert({
      where: { ticker: r.ticker },
      update: { gicsSubIndustry: r.code, gicsSetBy: "AGENT" },
      create: { ticker: r.ticker, companyName: r.companyName, exchange: r.exchange, gicsSubIndustry: r.code, gicsSetBy: "AGENT" },
    });
    written++;
  }
  return { written, skippedOwner };
}
