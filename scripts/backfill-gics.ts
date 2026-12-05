/**
 * backfill-gics.ts
 *
 * ONE-OFF (expert review 1.14-8). Classifies every stock the app knows in
 * GICS (each stock record, thesis and position, closed ones included) plus
 * the S&P 500 names the Market heatmap needs, and saves each one's
 * sub-industry on its stock record as the agent's. A small model picks from
 * the 163 (lib/universe/classify.ts), a second model checks it, with Finnhub's word and the SEC's
 * industry code as hints; for an S&P 500 name, the sector of the SPDR fund
 * holding it is the check. The owner's pick is never touched.
 *
 * Two steps, so nothing is written before a person reads the picks:
 *   1. Dry run: writes <out>.json (every pick) and <out>.md (the
 *      disagreements first, then every pick by sector and industry).
 *   2. Write: saves the picks from that reviewed JSON, with any corrections.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --out=/path/gics-dry-run
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --out=/path/x --ticker=MU,GEV --no-sp500
 *   npx tsx --env-file=.env.local scripts/backfill-gics.ts --write --from=/path/gics-dry-run.json --override=KEYS:45203010,LUXE:25503030
 *
 * Cost: about 1,030 tickers in batches of 20, about 52 calls on gpt-5.4 (the
 * pick) and 52 on gpt-4.1 (the second opinion; a different pick is flagged),
 * a few dollars in all. Finnhub's profile is throttled to its rate limit, so
 * the dry run takes about 20 minutes.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { gatherTickers, gatherHints, pickAll, writePicks, type PickRow } from "@/lib/universe/backfill-gics";
import { CLASSIFY_MODEL } from "@/lib/universe/classify";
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
  log(`${g.tickers.length} tickers`);
  const stocks = await gatherHints(g, log);
  const rows = await pickAll(stocks, { model: arg("model") ?? CLASSIFY_MODEL, log });
  writeFileSync(`${out}.json`, JSON.stringify({ model: arg("model") ?? CLASSIFY_MODEL, at: new Date().toISOString(), rows }, null, 1));
  writeFileSync(`${out}.md`, report(rows));
  log(`wrote ${out}.json and ${out}.md`);
}

function report(rows: PickRow[]): string {
  const flagged = rows.filter((r) => r.flags.length && !r.flags.includes("set by the owner: kept"));
  const sectorFlags = flagged.filter((r) => r.flags.some((f) => f.startsWith("SPDR") || f.startsWith("Finnhub")));
  const lines: string[] = [];
  const cell = (s: string | null) => (s ?? "").replace(/\|/g, "/");
  lines.push(`# GICS backfill: dry run`, ``);
  lines.push(`${rows.length} tickers. ${rows.filter((r) => r.code).length} picked; ${rows.filter((r) => !r.code).length} left empty; ${sectorFlags.length} where the sector differs from Finnhub's word or the SPDR fund holding it; ${rows.filter((r) => r.flags.includes("model unsure")).length} the model was unsure of; ${rows.filter((r) => r.secondOpinion).length} where the second model picked differently.`, ``);
  lines.push(`## To read before writing`, ``, `Sector disagreements first, then the rest.`, ``, `| Ticker | Company | Pick | Sector | Industry | Sub-industry | Confidence | Finnhub | SEC SIC | Why |`, `|---|---|---|---|---|---|---|---|---|---|`);
  const order = [...sectorFlags, ...flagged.filter((r) => !sectorFlags.includes(r))];
  for (const r of order) lines.push(`| ${r.ticker} | ${cell(r.companyName)} | ${r.code ?? ""} | ${cell(r.sector)} | ${cell(r.industry)} | ${cell(r.subIndustry)} | ${r.confidence ?? ""} | ${cell(r.finnhubIndustry)} | ${cell(r.sic)} | ${r.flags.join("; ")} |`);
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
    lines.push(`- ${r.ticker} (${cell(r.companyName)}): ${r.subIndustry}${r.sources.includes("S&P 500") && r.sources.length === 1 ? "" : ` [${r.sources.filter((s) => s !== "stock record").join(", ")}]`}`);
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
  const toWrite = rows
    .filter((r) => r.currentSetBy !== "OWNER")
    .map((r) => ({ ...r, code: overrides.get(r.ticker) ?? r.code }))
    .filter((r) => isGicsSubIndustry(r.code));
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
