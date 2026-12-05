/**
 * spdr-holdings: the 11 Select Sector SPDR funds' published holdings. Each
 * S&P 500 company is in exactly one of them, and each fund is one GICS
 * sector, so together they give the S&P 500's names and each one's sector,
 * free. Read by the GICS backfill as a check on its picks and as the list of
 * names the heatmap needs (expert review 1.14-8, 1.14-11). Not a price:
 * the daily file changes only when the index does.
 *
 * SPY's own file gives each name's weight in the S&P 500 (its float-adjusted
 * market value over the index's): the size of its box on the heatmap.
 */
import { unzipSync, strFromU8 } from "fflate";
import { GICS_SECTOR_NODES, type GicsSector } from "@/lib/universe/gics";

export interface SpdrHolding {
  ticker: string;
  name: string;
  /** The fund that holds it, and so its GICS sector. */
  fund: string;
  sector: GicsSector;
}

const holdingsUrl = (fund: string) =>
  `https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${fund.toLowerCase()}.xlsx`;

/** The cells of an xlsx's first sheet, row by row, strings resolved. */
export function readXlsxRows(file: Uint8Array): string[][] {
  const files = unzipSync(file, { filter: (f) => f.name === "xl/sharedStrings.xml" || f.name === "xl/worksheets/sheet1.xml" });
  const shared = files["xl/sharedStrings.xml"] ? strFromU8(files["xl/sharedStrings.xml"]) : "";
  const strings = [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    decodeXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = c[1].split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const isShared = /t="s"/.test(c[2]);
      const inline = c[3]?.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/)?.[1];
      const v = c[3]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      cells[col] = inline != null ? decodeXml(inline) : v == null ? "" : isShared ? (strings[Number(v)] ?? "") : decodeXml(v);
    }
    rows.push(Array.from(cells, (x) => x ?? ""));
  }
  return rows;
}

function decodeXml(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}

/** One fund's holdings rows: the stocks only, cash and futures lines dropped. */
export function parseHoldings(rows: string[][], fund: string, sector: GicsSector): SpdrHolding[] {
  const header = rows.findIndex((r) => r.some((c) => /^ticker$/i.test(c)));
  if (header < 0) return [];
  const tCol = rows[header].findIndex((c) => /^ticker$/i.test(c));
  const nCol = rows[header].findIndex((c) => /^name$/i.test(c));
  const out: SpdrHolding[] = [];
  for (const r of rows.slice(header + 1)) {
    const ticker = (r[tCol] ?? "").trim().toUpperCase();
    if (!/^[A-Z]{1,5}([.-][A-Z])?$/.test(ticker)) continue;
    out.push({ ticker: ticker.replace("-", "."), name: (r[nCol] ?? ticker).trim(), fund, sector });
  }
  return out;
}

/** The S&P 500 by sector, from the 11 funds' files. A fund that can't be read is named in `failed`. */
export async function loadSpdrHoldings(): Promise<{ holdings: SpdrHolding[]; failed: string[] }> {
  const holdings: SpdrHolding[] = [];
  const failed: string[] = [];
  for (const s of GICS_SECTOR_NODES) {
    const fund = s.fund!;
    try {
      const res = await fetch(holdingsUrl(fund), {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = readXlsxRows(new Uint8Array(await res.arrayBuffer()));
      const got = parseHoldings(rows, fund, s.name as GicsSector);
      if (got.length === 0) throw new Error("no holdings rows");
      holdings.push(...got);
    } catch (err) {
      console.warn(`[spdr-holdings] ${fund}: ${err instanceof Error ? err.message : err}`);
      failed.push(fund);
    }
  }
  return { holdings, failed };
}

export interface IndexWeight {
  ticker: string;
  name: string;
  /** Its share of the S&P 500, in percent: its float-adjusted market value over the index's. */
  weight: number;
}

/** SPY's holdings rows → each stock's weight. Cash and futures lines dropped. */
export function parseIndexWeights(rows: string[][]): IndexWeight[] {
  const header = rows.findIndex((r) => r.some((c) => /^ticker$/i.test(c)));
  if (header < 0) return [];
  const col = (re: RegExp) => rows[header].findIndex((c) => re.test(c));
  const tCol = col(/^ticker$/i);
  const nCol = col(/^name$/i);
  const wCol = col(/^weight$/i);
  if (wCol < 0) return [];
  const out: IndexWeight[] = [];
  for (const r of rows.slice(header + 1)) {
    const ticker = (r[tCol] ?? "").trim().toUpperCase();
    const weight = Number(r[wCol]);
    if (!/^[A-Z]{1,5}([.-][A-Z])?$/.test(ticker) || !(weight > 0)) continue;
    out.push({ ticker: ticker.replace("-", "."), name: (r[nCol] ?? ticker).trim(), weight });
  }
  return out;
}

/**
 * The S&P 500's names and weights, from SPY's daily file; null when it can't
 * be read. Kept for six hours: the file changes once a day, and it is not a
 * price (the day's move comes from the live quote).
 */
export async function loadSp500Weights(): Promise<IndexWeight[] | null> {
  try {
    const res = await fetch(holdingsUrl("SPY"), {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(20_000),
      next: { revalidate: 6 * 3600 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const got = parseIndexWeights(readXlsxRows(new Uint8Array(await res.arrayBuffer())));
    if (got.length === 0) throw new Error("no holdings rows");
    return got;
  } catch (err) {
    console.warn(`[spdr-holdings] SPY: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
