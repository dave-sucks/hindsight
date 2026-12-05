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
