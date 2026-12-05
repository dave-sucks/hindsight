/**
 * backfill-gics: fills `StockInfo.gicsSubIndustry` for the stocks the app
 * knows, by the small model's pick from the 163 (`classify.ts`). Shared by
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
}

export interface PickRow {
  ticker: string;
  companyName: string;
  exchange: string | null;
  sources: string[];
  code: string | null;
  sector: string | null;
  industry: string | null;
  subIndustry: string | null;
  confidence: string | null;
  /** The second model's pick, where it differs. */
  secondOpinion: string | null;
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
  const spdr = opts.sp500 ? await loadSpdrHoldings() : { holdings: [] as SpdrHolding[], failed: [] as string[] };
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
  return { tickers, sources, infoBy, spdrBy, spdrFailed: spdr.failed };
}

/** The hints for each ticker: Finnhub's profile (name, word, exchange) and the SEC's code. */
export async function gatherHints(
  g: Awaited<ReturnType<typeof gatherTickers>>,
  log: (msg: string) => void = () => {},
): Promise<StockToClassify[]> {
  const sec = await loadCompanyList().catch(() => null);
  const out: StockToClassify[] = [];
  for (const [i, T] of g.tickers.entries()) {
    const info = g.infoBy.get(T);
    const spdr = g.spdrBy.get(T);
    const { data } = await finnhub(`/stock/profile2?symbol=${encodeURIComponent(T)}`).catch(() => ({ data: null }));
    const profile = (data ?? {}) as { name?: string; finnhubIndustry?: string; exchange?: string };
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
 * Each stock's pick by the main model, checked against a second model's;
 * the owner's picks and stocks with nothing to classify are skipped.
 */
export async function pickAll(
  stocks: StockToClassify[],
  opts: { batchSize?: number; model?: string; secondModel?: string | null; log?: (msg: string) => void } = {},
): Promise<PickRow[]> {
  const size = opts.batchSize ?? 20;
  const todo = stocks.filter((s) => s.currentSetBy !== "OWNER" && !s.noCompanyData);
  const second = opts.secondModel === undefined ? SECOND_OPINION_MODEL : opts.secondModel;
  const [picks, seconds] = await Promise.all([
    picksFrom(todo, opts.model ?? CLASSIFY_MODEL, size, opts.log),
    second ? picksFrom(todo, second, size, opts.log) : Promise.resolve(new Map<string, { code: string; confidence: string }>()),
  ]);
  return stocks.map((s) => {
    const owner = s.currentSetBy === "OWNER";
    const pick = owner ? { code: s.current!, confidence: "owner" } : picks.get(s.ticker) ?? null;
    const place = gicsPlace(pick?.code);
    const fSector = finnhubSector(s.finnhubIndustry);
    const flags: string[] = [];
    if (owner) flags.push("set by the owner: kept");
    else if (s.noCompanyData) flags.push("no company data (a fund or a delisted name): left empty");
    else if (!place) flags.push("no pick");
    if (place && !owner) {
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
      sector: place?.sector.name ?? null,
      industry: place?.industry.name ?? null,
      subIndustry: place?.subIndustry.name ?? null,
      confidence: pick?.confidence ?? null,
      secondOpinion: (() => {
        const other = seconds.get(s.ticker);
        return other && pick && other.code !== pick.code ? other.code : null;
      })(),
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
 * Saves each pick as the agent's, never over the owner's. A stock with no
 * record gets one, with its name and exchange. Returns what it wrote.
 */
/**
 * A pick the unattended paths save (first sight and the quarterly sweep):
 * a code with no flag, so no second model or hint disagrees and the model
 * didn't say unsure. The one-off backfill writes what the owner's read of
 * its dry run approved instead.
 */
export function isSurePick(r: Pick<PickRow, "code" | "flags">): boolean {
  return !!r.code && r.flags.length === 0;
}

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
