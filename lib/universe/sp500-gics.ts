/**
 * sp500-gics: each S&P 500 company's official GICS sector and sub-industry,
 * from Wikipedia's "List of S&P 500 companies" (its table names both for
 * every member). Read fresh, once per run, by the GICS backfill, the
 * quarterly sweep and first sight (`lib/universe/backfill-gics.ts`): for an
 * S&P 500 name the table is the pick and the model's pick is only the check.
 * No copy of the table is kept in the repo. Expert review 1.14-8.
 *
 * Never a guess: a row whose sub-industry isn't one of the 163 names, or
 * whose sector disagrees with that sub-industry's sector, is left out (and
 * named in `skipped`); a page that can't be read or whose table has changed
 * shape gives `null`, and the caller falls back to the model and says so.
 */
import { gicsCodeOfName, gicsPlace, type GicsSubIndustryCode } from "@/lib/universe/gics";

export const SP500_TABLE_URL = "https://en.wikipedia.org/w/index.php?title=List_of_S%26P_500_companies&action=raw";
/** Named on every pick the table makes. */
export const SP500_TABLE_SOURCE = "Wikipedia, List of S&P 500 companies";

export interface Sp500Gics {
  /** Ticker (BRK.B, with a dot) → its sub-industry code. */
  byTicker: Map<string, GicsSubIndustryCode>;
  /** Rows the table names that aren't used, with why. */
  skipped: string[];
}

/** A wikitext cell's plain text: templates to their last argument, links to their label, references and tags dropped. */
function plain(cell: string): string {
  return cell
    .replace(/<ref[^>]*\/>/g, "")
    .replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/\{\{([^{}]*)\}\}/g, (_, inner: string) => inner.split("|").pop() ?? "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The cells of one table row (cells on their own lines or joined by `||`). */
function cells(lines: string[], marker: "|" | "!"): string[] {
  const sep = marker === "|" ? "||" : "!!";
  return lines.filter((l) => l.startsWith(marker)).flatMap((l) => l.replace(marker === "|" ? /^\|\|?/ : /^!!?/, "").split(sep)).map(plain);
}

/** The constituents table, parsed. Pure. Null when the table or its columns aren't there. */
export function parseSp500Table(wikitext: string): Sp500Gics | null {
  const start = wikitext.search(/\{\|[^\n]*id="constituents"/);
  if (start < 0) return null;
  const end = wikitext.indexOf("\n|}", start);
  const body = wikitext.slice(wikitext.indexOf("\n", start) + 1, end < 0 ? undefined : end);
  const rows = body.split(/\n\|-[^\n]*/).map((r) => r.split("\n").map((l) => l.trim()).filter(Boolean)).filter((r) => r.length);
  const headerRow = rows.find((r) => r.some((l) => l.startsWith("!")));
  if (!headerRow) return null;
  const header = cells(headerRow, "!");
  const col = (name: string) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const [iSym, iSector, iSub] = [col("Symbol"), col("GICS Sector"), col("GICS Sub-Industry")];
  if (iSym < 0 || iSector < 0 || iSub < 0) return null;

  const byTicker = new Map<string, GicsSubIndustryCode>();
  const skipped: string[] = [];
  for (const r of rows) {
    if (r === headerRow) continue;
    const c = cells(r, "|");
    const ticker = c[iSym]?.toUpperCase();
    if (!ticker) continue;
    const code = gicsCodeOfName(c[iSub]);
    if (!code) {
      skipped.push(`${ticker}: "${c[iSub] ?? ""}" is not one of the 163`);
      continue;
    }
    if (gicsPlace(code)!.sector.name !== c[iSector]) {
      skipped.push(`${ticker}: "${c[iSub]}" is not in the sector the table names, "${c[iSector] ?? ""}"`);
      continue;
    }
    byTicker.set(ticker, code);
  }
  // The index has about 500 members: far fewer read means the table changed shape.
  return byTicker.size >= 450 ? { byTicker, skipped } : null;
}

/** Fetches and parses the table. Null (with why) when it can't be read or its shape changed. */
export async function loadSp500Gics(): Promise<{ table: Sp500Gics | null; problem: string | null }> {
  try {
    const res = await fetch(SP500_TABLE_URL, {
      headers: { "User-Agent": "gics-table-reader/1.0" },
      next: { revalidate: 24 * 3600 },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { table: null, problem: `${SP500_TABLE_SOURCE}: HTTP ${res.status}` };
    const table = parseSp500Table(await res.text());
    return table ? { table, problem: null } : { table: null, problem: `${SP500_TABLE_SOURCE}: the table's shape changed (no Symbol, GICS Sector and GICS Sub-Industry columns, or under 450 rows read)` };
  } catch (e) {
    return { table: null, problem: `${SP500_TABLE_SOURCE}: ${e instanceof Error ? e.message : String(e)}` };
  }
}
