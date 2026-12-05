/**
 * stock-gics: a stock's saved place in GICS, read from its own record
 * (`StockInfo.gicsSubIndustry`). The one read of the classification; every
 * level and fund comes from the table (`gics.ts`). A stock not yet
 * classified reads as null, never guessed from a vendor's word.
 */
import { prisma } from "@/lib/prisma";
import { gicsPlace, type GicsPlace } from "@/lib/universe/gics";

export interface StockGics {
  place: GicsPlace;
  setBy: "AGENT" | "OWNER";
}

/** Each ticker's saved classification; a ticker missing from the map is not classified. */
export async function getStockGics(tickers: readonly string[]): Promise<Map<string, StockGics>> {
  const out = new Map<string, StockGics>();
  const upper = [...new Set(tickers.map((t) => t.toUpperCase()))];
  if (upper.length === 0) return out;
  const rows = await prisma.stockInfo.findMany({
    where: { ticker: { in: upper }, gicsSubIndustry: { not: null } },
    select: { ticker: true, gicsSubIndustry: true, gicsSetBy: true },
  });
  for (const r of rows) {
    const place = gicsPlace(r.gicsSubIndustry);
    if (place) out.set(r.ticker, { place, setBy: r.gicsSetBy ?? "AGENT" });
  }
  return out;
}

/** The stock page's chips: the four names and who set them. */
export function gicsChip(g: StockGics | null | undefined) {
  if (!g) return null;
  return {
    code: g.place.subIndustry.code,
    sector: g.place.sector.name,
    industry: g.place.industry.name,
    subIndustry: g.place.subIndustry.name,
    setBy: g.setBy,
  };
}

/**
 * The owner's pick (expert review 1.14-3): saved as his, and nothing an agent
 * runs overwrites it. A stock without a record gets one from its identity.
 */
export async function setOwnerGics(ticker: string, code: string): Promise<StockGics> {
  const place = gicsPlace(code);
  if (!place) throw new Error(`${code} is not one of the 163 GICS sub-industries`);
  const T = ticker.toUpperCase();
  const { getStockInfo } = await import("@/lib/actions/stock-info");
  const identity = await getStockInfo(T);
  await prisma.stockInfo.upsert({
    where: { ticker: T },
    update: { gicsSubIndustry: code, gicsSetBy: "OWNER" },
    create: { ticker: T, companyName: identity.companyName, exchange: identity.exchange, gicsSubIndustry: code, gicsSetBy: "OWNER" },
  });
  return { place, setBy: "OWNER" };
}

/**
 * The research agent's pick from its save (expert review 1.14-8): saved
 * when it differs from the one on the stock, never over the owner's.
 * Returns the names before and after when it changed anything.
 */
export async function saveAgentGics(ticker: string, code: string | null): Promise<{ from: string | null; to: string } | null> {
  const place = gicsPlace(code);
  if (!place) return null;
  const T = ticker.toUpperCase();
  const row = await prisma.stockInfo.findUnique({ where: { ticker: T }, select: { gicsSubIndustry: true, gicsSetBy: true } });
  if (row?.gicsSetBy === "OWNER" || row?.gicsSubIndustry === code) return null;
  const { getStockInfo } = await import("@/lib/actions/stock-info");
  const identity = row ? null : await getStockInfo(T);
  await prisma.stockInfo.upsert({
    where: { ticker: T },
    update: { gicsSubIndustry: code, gicsSetBy: "AGENT" },
    create: { ticker: T, companyName: identity?.companyName ?? T, exchange: identity?.exchange ?? null, gicsSubIndustry: code, gicsSetBy: "AGENT" },
  });
  return { from: gicsPlace(row?.gicsSubIndustry)?.subIndustry.name ?? null, to: place.subIndustry.name };
}
