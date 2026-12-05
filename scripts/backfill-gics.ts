/**
 * backfill-gics.ts
 *
 * ONE-OFF (expert review 1.14-8). Classifies every stock the app knows in
 * GICS (each stock record, thesis and position, closed ones included) plus
 * the S&P 500 names the Market heatmap needs, and saves each one's
 * sub-industry on its stock record as the agent's. An S&P 500 member takes
 * its official sub-industry from the index's published table
 * (lib/universe/sp500-gics.ts), the model's pick only a logged check; any
 * other stock takes a small model's pick from the 163
 * (lib/universe/classify.ts), checked by a second model, with Finnhub's
 * word and the SEC's industry code as hints. The owner's pick is never
 * touched.
 *
 * Two steps, so nothing is written before a person reads the picks:
 *   1. Dry run: writes <out>.json (every pick and its source) and <out>.md
 *      (the flagged rows, then where the model disagreed with the S&P 500
 *      table, then every pick by sector and industry). `--pick=T:CODE,...`
 *      records a reviewer's pick for a flagged stock, saved as the agent's.
 *   2. Write: saves the sure picks from that reviewed JSON (`isSurePick`: the
 *      table's, the reviewer's, and the model's with no flag); a flagged
 *      stock stays empty for the research agent's save or the owner's pick.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --out=/path/gics-dry-run
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --out=/path/x --ticker=MU,GEV --no-sp500
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --out=/path/gics-dry-run --pick=AAON:20102010,MP:15104020
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --write --from=/path/gics-dry-run.json --override=KEYS:45203010,LUXE:25503030
 *
 * Cost: about 870 tickers in batches of 20: about 44 calls on gpt-5.4 (the
 * pick, and the check on each S&P 500 table pick) and about 19 on gpt-4.1
 * (the second opinion on the rest; a different pick is flagged), a few
 * dollars in all. Finnhub's profile is paced under its rate limit and waits
 * a limit out rather than losing the hint, so the dry run takes about 25
 * minutes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { gatherTickers, gatherHints, isSurePick, pickAll, writePicks, type PickRow } from "@/lib/universe/backfill-gics";
import { CLASSIFY_MODEL } from "@/lib/universe/classify";
import { SP500_TABLE_SOURCE } from "@/lib/universe/sp500-gics";
import { isGicsSubIndustry, gicsPlace } from "@/lib/universe/gics";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const flag = (name: string) => process.argv.includes(`--${name}`);
const log = (m: string) => console.log(`[backfill-gics] ${m}`);

async function dryRun() {
  const out = arg("out");
  if (!out) throw new Error("--out=<path without extension> is required");
  const only = arg("ticker")?.toUpperCase().split(",").filter(Boolean);
  const g = await gatherTickers({ sp500: !flag("no-sp500"), only, emptyOnly: flag("empty-only") });
  if (g.spdrFailed.length) log(`SPDR files not read: ${g.spdrFailed.join(", ")} (their names get no SPDR check)`);
  const sp500Table = g.sp500Table ? `${g.sp500Table.byTicker.size} members read` : `NOT READ, S&P 500 names fall back to the model: ${g.sp500Problem}`;
  log(`S&P 500 table: ${sp500Table}`);
  for (const sk of g.sp500Table?.skipped ?? []) log(`S&P 500 table row not used: ${sk}`);
  log(`${g.tickers.length} tickers`);
  const stocks = await gatherHints(g, log);
  const rows = reviewerPicks(await pickAll(stocks, { model: arg("model") ?? CLASSIFY_MODEL, log }));
  writeFileSync(`${out}.json`, JSON.stringify({ model: arg("model") ?? CLASSIFY_MODEL, at: new Date().toISOString(), sp500Table, rows }, null, 1));
  writeFileSync(`${out}.md`, report(rows, sp500Table));
  log(`wrote ${out}.json and ${out}.md`);
}

/** `--pick=T:CODE,...`: a reviewer's pick for a stock the dry run flagged, saved as the agent's like any sure pick. */
function reviewerPicks(rows: PickRow[]): PickRow[] {
  const picks = new Map(
    (arg("pick") ?? "").split(",").filter(Boolean).map((p) => {
      const [t, code] = p.split(":");
      if (!isGicsSubIndustry(code)) throw new Error(`pick ${p}: ${code} is not one of the 163 sub-industries`);
      return [t.toUpperCase(), code] as const;
    }),
  );
  for (const t of picks.keys()) if (!rows.some((r) => r.ticker === t)) throw new Error(`pick ${t}: not among the stocks read`);
  return rows.map((r) => {
    const code = picks.get(r.ticker);
    if (!code || r.currentSetBy === "OWNER") return r;
    const place = gicsPlace(code)!;
    log(`reviewer's pick ${r.ticker} → ${code} ${place.subIndustry.name} (was ${r.code ?? "no pick"}: ${r.flags.join("; ") || "sure"})`);
    return { ...r, code, source: "the reviewer's pick (expert review 1.14)", sector: place.sector.name, industry: place.industry.name, subIndustry: place.subIndustry.name, confidence: "reviewer", flags: [] };
  });
}

function report(rows: PickRow[], sp500Table: string): string {
  const flagged = rows.filter((r) => r.flags.length && !r.flags.includes("set by the owner: kept"));
  const sectorFlags = flagged.filter((r) => r.flags.some((f) => f.startsWith("SPDR") || f.startsWith("Finnhub")));
  const lines: string[] = [];
  const cell = (s: string | null) => (s ?? "").replace(/\|/g, "/");
  lines.push(`# GICS backfill: dry run`, ``);
  lines.push(`S&P 500 table (${SP500_TABLE_SOURCE}): ${sp500Table}.`, ``);
  lines.push(`${rows.length} tickers. ${rows.filter(isSurePick).length} sure (the write saves these: ${rows.filter((r) => isSurePick(r) && r.source === SP500_TABLE_SOURCE).length} from the S&P 500 table, ${rows.filter((r) => isSurePick(r) && r.source?.startsWith("model")).length} the model's, ${rows.filter((r) => isSurePick(r) && r.confidence === "reviewer").length} a reviewer's). ${rows.filter((r) => r.code).length} picked; ${rows.filter((r) => !r.code).length} left empty; ${sectorFlags.length} where the sector differs from Finnhub's word or the SPDR fund holding it; ${rows.filter((r) => r.flags.includes("model unsure")).length} the model was unsure of; ${rows.filter((r) => r.secondOpinion).length} where the second model picked differently.`, ``);
  lines.push(`## To read before writing`, ``, `Sector disagreements first, then the rest.`, ``, `| Ticker | Company | Pick | Sector | Industry | Sub-industry | Confidence | Finnhub | SEC SIC | Why |`, `|---|---|---|---|---|---|---|---|---|---|`);
  const order = [...sectorFlags, ...flagged.filter((r) => !sectorFlags.includes(r))];
  for (const r of order) lines.push(`| ${r.ticker} | ${cell(r.companyName)} | ${r.code ?? ""} | ${cell(r.sector)} | ${cell(r.industry)} | ${cell(r.subIndustry)} | ${r.confidence ?? ""} | ${cell(r.finnhubIndustry)} | ${cell(r.sic)} | ${r.flags.join("; ")} |`);
  const disagree = rows.filter((r) => r.modelDisagrees);
  lines.push(``, `## S&P 500: where the model disagreed with the table (${disagree.length}; the table's pick is saved)`, ``, `| Ticker | Company | Table | Model |`, `|---|---|---|---|`);
  for (const r of disagree) lines.push(`| ${r.ticker} | ${cell(r.companyName)} | ${cell(r.subIndustry)} (${r.code}) | ${cell(gicsPlace(r.modelDisagrees)?.subIndustry.name ?? r.modelDisagrees)} (${r.modelDisagrees}) |`);
  lines.push(``, `## Every pick, by sector and industry`, ``);
  const picked = rows.filter((r) => r.code).sort((a, b) => a.code!.localeCompare(b.code!) || a.ticker.localeCompare(b.ticker));
  let lastSector = "";
  let lastIndustry = "";
  for (const r of picked) {
    if (r.sector !== lastSector) {
      lines.push(``, `### ${r.sector}`);
      lastSector = r.sector!;
      lastIndustry = "";
    }
    if (r.industry !== lastIndustry) {
      lines.push(``, `**${r.industry}**`, ``);
      lastIndustry = r.industry!;
    }
    lines.push(`- ${r.ticker} (${cell(r.companyName)}): ${r.subIndustry}${r.sources.includes("S&P 500") && r.sources.length === 1 ? "" : ` [${r.sources.filter((s) => s !== "stock record").join(", ")}]`}${isSurePick(r) ? "" : " (flagged: not saved)"}; ${r.source}`);
  }
  return lines.join("\n") + "\n";
}

async function write() {
  const from = arg("from");
  if (!from) throw new Error("--write needs --from=<the reviewed dry-run .json>");
  const { rows } = JSON.parse(readFileSync(from, "utf8")) as { rows: PickRow[] };
  const overrides = new Map(
    (arg("override") ?? "").split(",").filter(Boolean).map((p) => {
      const [t, code] = p.split(":");
      if (!isGicsSubIndustry(code)) throw new Error(`override ${p}: ${code} is not one of the 163 sub-industries`);
      return [t.toUpperCase(), code] as const;
    }),
  );
  // The sure picks only (the table's, a reviewer's, the model's with no flag), plus any override typed here.
  const toWrite = rows
    .filter((r) => r.currentSetBy !== "OWNER")
    .filter((r) => overrides.has(r.ticker) || isSurePick(r))
    .map((r) => ({ ...r, code: overrides.get(r.ticker) ?? r.code }))
    .filter((r) => isGicsSubIndustry(r.code));
  log(`${toWrite.length} sure picks to save; ${rows.filter((r) => r.currentSetBy !== "OWNER" && !overrides.has(r.ticker) && !isSurePick(r)).length} flagged left empty`);
  for (const [t, code] of overrides) log(`override ${t} → ${code} ${gicsPlace(code)!.subIndustry.name}`);
  const res = await writePicks(toWrite);
  log(`wrote ${res.written}; kept ${res.skippedOwner} the owner set`);
}

(flag("write") ? write() : dryRun())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
