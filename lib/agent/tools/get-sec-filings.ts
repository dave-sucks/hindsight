/**
 * get_sec_filings — SEC filings, any way you need to ask.
 *
 * One tool over one search (lib/market-data/sec-filings → searchFilings):
 *   WHERE  one company, several, your book (holdings + watches), the whole
 *          market, or the whole market minus your book (discovery);
 *   WHAT   any EDGAR form, any 8-K item code, or a tier (serious / material);
 *   WHEN   any window up to a year.
 * Each filing comes back with what it IS in plain words, a tier and a link.
 * New activist stakes (13D) across the market come back grouped by company
 * with who took the stake; everything else is a plain list. A search that
 * hit its page cap, or failed, says so in words — never "nothing filed".
 *
 * And one way to READ: `read` takes a filing's link or accession number and
 * returns the text of that filing, or of its press-release exhibit
 * (lib/market-data/filing-text → readFilingText). The list says what kind of
 * event a filing is; only the text says what happened.
 *
 * And one way to FIND: `find` takes the stocks, a form and a phrase, reads
 * each stock's newest filing of that form and returns the lines that hold the
 * phrase, with no link to pass back (docs/plans/TOOLS.md §3: the FDA dates
 * agent made 10 calls for five cash figures).
 *
 * The filing trigger reads the same search. The model gets each filing once
 * (`filingsForModel`): the screen's display rows repeat the data rows, so it
 * reads the rows, the first MODEL_CAP of them, and a count of the rest with
 * how to narrow the search (expert review 4.4-9).
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import {
  searchFilings,
  SYMBOL_FILING_FORMS,
  type FilingResults,
  type FilingSearch,
  type FoundFiling,
} from "@/lib/market-data/sec-filings";
import { describeFilingEvent, FORM_NAMES, ITEM_NAMES, type SecFiling } from "@/lib/market-data/sec-events";
import { FILING_TEXT_CAP, readFilingText, type FilingReadResult } from "@/lib/market-data/filing-text";
import type { ToolResult } from "@/lib/agent/tool-result";

const TIER_WORD: Record<SecFiling["tier"], string> = {
  RED: "serious",
  MATERIAL: "material",
  CONTEXT: "routine",
};

type Scope = "company" | "coverage" | "universe" | "all";

/** Exchanges worth a look in a market-wide search — OTC shells file a lot. */
const LISTED = new Set(["Nasdaq", "NYSE", "CBOE"]);
const VISIBLE_CAP = 25;
const DATA_CAP = 300;
/** The most filings (or companies, for stakes) the model reads from one search. */
export const MODEL_CAP = 50;

/**
 * What the model reads of a search: each filing once, as its data row, without
 * the screen's display rows that repeat them; past MODEL_CAP, a count of the
 * rest and how to narrow. A filing's text (`read`) passes through whole.
 */
export function filingsForModel(result: ToolResult<unknown>): ToolResult<unknown> | string {
  if (!result.ok || !result.data || typeof result.data !== "object") return result;
  const d = result.data as Record<string, unknown>;
  // A find's lines, as text: no links to pass back.
  if (Array.isArray(d.found) && typeof d.text === "string") return d.text;
  const key = Array.isArray(d.rows) ? "rows" : Array.isArray(d.filings) ? "filings" : null;
  if (!key) return result;
  const { items: _items, filings: _filings, rows: _rows, ...rest } = d;
  void _items;
  void _filings;
  void _rows;
  const list = d[key] as unknown[];
  const total = typeof d.count === "number" ? d.count : list.length;
  const left = total - Math.min(list.length, MODEL_CAP);
  return {
    ...result,
    data: {
      ...rest,
      [key]: list.slice(0, MODEL_CAP),
      ...(left > 0 ? { more: `${left} more not shown. Narrow the search with a symbol, forms, items, a tier or fewer days.` } : {}),
    },
  };
}

/**
 * Where the tool reads from: the clock its window ends on, the search and the
 * read. The live tool reads EDGAR now; the past-evening test (lib/agent/
 * discovery/past-evening.ts) hands it a source cut to a past evening.
 */
export interface SecFilingsSource {
  now: () => Date;
  search: (q: FilingSearch) => Promise<FilingResults>;
  read: (q: { ref: string; part?: "filing" | "press_release"; whole?: boolean }) => Promise<FilingReadResult>;
}

/** The most lines `find` gives from one filing, and the characters of each. */
export const FIND_LINES = 6;
const FIND_LINE_CHARS = 320;
/** How far back `find` looks for a stock's newest filing of the form: a 10-K is a year apart. */
const FIND_DAYS = 400;

export const secFilingsOver = (source: SecFilingsSource) => defineTool({
  description:
    "SEC filings from EDGAR. Search the companies you name (`symbols`), your book (`scope`) or the market, " +
    "by form (`forms`), 8-K item (`items`: \"5.02\" officer change, \"4.02\" past financials unreliable, \"2.01\" acquisition, " +
    "\"8.01\"/\"7.01\" other events, where FDA outcomes land), `tier` and `days`. Each filing comes with the kind of event " +
    "in plain words, its tier and a link: the kind, not what happened. New activist stakes (13D) come back grouped by who took them. " +
    `\`read\` (a filing's \`url\` or accession number) returns that filing's text, capped at ${FILING_TEXT_CAP.toLocaleString("en-US")} characters; ` +
    "`part: \"press_release\"` reads its press release (EX-99), where an 8-K's detail usually is. Read a filing before you " +
    "quote it, take a date from it or act on it, and quote only words the text contains; say so when a read failed or was cut. " +
    "`find` (a phrase, with `symbols` and `forms`) reads each stock's newest filing of those forms and returns the lines that hold the phrase, " +
    "e.g. symbols [\"MRNA\", \"VRTX\"], forms [\"10-Q\", \"10-K\"], find \"cash and cash equivalents\": one call for every stock's figure. " +
    "Market-wide results carry no company size: check it with get_stock_data.",
  schema: z.object({
    symbols: z.array(z.string()).max(50).optional().describe('The companies, e.g. ["MU"] or ["MRNA", "VRTX"].'),
    scope: z
      .enum(["company", "coverage", "universe", "all"])
      .optional()
      .describe(
        "'company': the symbols given (the default when any are given). 'coverage': the stocks we hold or watch (the default otherwise). 'universe': the whole market minus those. 'all': the whole market.",
      ),
    forms: z
      .array(z.string().min(1).max(20))
      .max(15)
      .optional()
      .describe('EDGAR form names, e.g. ["8-K"], ["SCHEDULE 13D"], ["NT 10-K","NT 10-Q"], ["424B5","S-3"].'),
    items: z
      .array(z.string().min(4).max(5))
      .max(20)
      .optional()
      .describe('8-K item codes, e.g. ["5.02"] or ["4.02","4.01"]. Implies 8-K.'),
    tier: z
      .enum(["RED", "MATERIAL"])
      .optional()
      .describe("RED = serious filings only; MATERIAL = material or serious. Alone, it is the search; next to forms/items it filters them."),
    days: z
      .number()
      .int()
      .min(1)
      .max(365)
      .optional()
      .describe("How far back. Defaults: 90 for a company, 30 otherwise."),
    include_amendments: z
      .boolean()
      .optional()
      .describe("Keep amended 13Ds / offerings (amended 8-Ks are always kept). Default false."),
    read: z
      .string()
      .min(18)
      .max(400)
      .optional()
      .describe(
        'Read ONE filing\'s text instead of searching: its sec.gov link (the `url` on a filing row) or its accession number, e.g. "0001070081-26-000023". The search fields are ignored.',
      ),
    find: z
      .string()
      .min(2)
      .max(100)
      .optional()
      .describe(
        "A phrase to find in each stock's newest filing of the form in `forms` (needs `symbols` and `forms`), e.g. \"cash and cash equivalents\" in [\"10-Q\", \"10-K\"]: the lines that hold it, a few a stock. The other search fields are ignored.",
      ),
    part: z
      .enum(["filing", "press_release"])
      .optional()
      .describe(
        "With `read`: 'filing' = the filing's own document; 'press_release' = its press-release exhibit (EX-99). Default: the document the link points at, or the filing's own document for an accession number.",
      ),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",
  forModel: filingsForModel,

  progressLabel: (args) => {
    if (args.read) return args.part === "press_release" ? "Reading a filing's press release" : "Reading an SEC filing";
    if (args.find) return `Finding "${args.find}" in ${(args.symbols ?? []).map((n) => `$${n.toUpperCase()}`).join(", ")}'s newest ${(args.forms ?? []).join(" or ")}`;
    const scope = resolveScope(args);
    if (scope === "company") {
      return `Pulling SEC filings for ${(args.symbols ?? []).map((n) => `$${n.toUpperCase()}`).join(", ")}`;
    }
    return scope === "coverage"
      ? "Pulling SEC filings on your book"
      : scope === "universe"
        ? "Searching SEC filings across the market, outside your coverage"
        : "Searching SEC filings across the market";
  },

  execute: async (args, ctx) => {
    if (args.read) return readResult(await source.read({ ref: args.read, part: args.part }));
    if (args.find) return findResult(source, { symbols: args.symbols ?? [], forms: args.forms ?? [], phrase: args.find });

    const scope = resolveScope(args);
    const covered = bookTickers(ctx);
    const market = scope === "universe" || scope === "all";
    const days = args.days ?? (scope === "company" ? 90 : 30);

    let tickers: string[] | undefined;
    if (scope === "company") {
      tickers = [...(args.symbols ?? [])];
      if (tickers.length === 0) {
        return words('get_sec_filings with scope "company" needs symbols.');
      }
    } else if (scope === "coverage") {
      tickers = [...covered];
      if (tickers.length === 0) return words("No holdings or watches to search — your coverage is empty.");
    }

    // A market-wide search with nothing named would be every filing in
    // America; it defaults to the material-or-serious ones.
    const namedNothing = !args.forms?.length && !args.items?.length && !args.tier;
    const tier = args.tier ?? (market && namedNothing ? "MATERIAL" : undefined);

    const res = await source.search({
      tickers,
      forms: args.forms,
      items: args.items,
      tier,
      defaultForms: SYMBOL_FILING_FORMS,
      days,
      now: source.now(),
      includeAmendments: args.include_amendments,
    });

    const what = describeSearch({ forms: args.forms, items: args.items, tier });
    const where =
      scope === "company"
        ? tickers!.map((t) => `$${t.toUpperCase()}`).join(", ")
        : scope === "coverage"
          ? `your ${tickers!.length} holdings and watches`
          : scope === "universe"
            ? "the whole market (listed companies, outside your coverage)"
            : "the whole market (listed companies)";

    if (res.error) {
      return words(
        `SEC filings unavailable — ${res.error}. This is not "nothing filed". (Asked for ${what} on ${where}, last ${days} days.)`,
        { error: res.error },
      );
    }

    // Market-wide: listed companies only; universe also drops your book.
    let filings = res.filings;
    let unlisted = 0;
    let alreadyCovered = 0;
    if (market) {
      filings = filings.filter((f) => {
        if (!f.exchange || !LISTED.has(f.exchange)) {
          unlisted++;
          return false;
        }
        if (scope === "universe" && covered.has(f.ticker)) {
          alreadyCovered++;
          return false;
        }
        return true;
      });
    }

    const notes = searchNotes(res, { unlisted, alreadyCovered });
    const onlyStakes =
      market && (args.forms ?? []).length > 0 && args.forms!.every((f) => f.toUpperCase() === "SCHEDULE 13D");

    return onlyStakes
      ? stakeResult(filings, { days, where, notes })
      : listResult(filings, { days, where, what, notes, scope });
  },
});

export const getSecFilings = secFilingsOver({
  now: () => new Date(),
  search: (q) => searchFilings(q),
  read: (q) => readFilingText(q),
});

// ── Pieces ──────────────────────────────────────────────────────────────────

function resolveScope(args: { scope?: Scope; symbols?: string[] }): Scope {
  if (args.scope) return args.scope;
  return args.symbols?.length ? "company" : "coverage";
}

/** The analyst's book — the same coverage the earnings calendar uses. */
function bookTickers(ctx: unknown): Set<string> {
  const c = ctx as { watchlist?: string[]; positionTickers?: string[] } | undefined;
  return new Set([...(c?.watchlist ?? []), ...(c?.positionTickers ?? [])].map((t) => t.toUpperCase()));
}

/** "officer or director leaving or joining (5.02) filings" / "material or serious filings". */
export function describeSearch(q: { forms?: string[]; items?: string[]; tier?: "RED" | "MATERIAL" }): string {
  const parts = [
    ...(q.items ?? []).map((i) => `${ITEM_NAMES[i] ?? "item"} (${i})`),
    ...(q.forms ?? []).map((f) => {
      const F = f.toUpperCase();
      return FORM_NAMES[F] ? `${F} (${FORM_NAMES[F]})` : F;
    }),
  ];
  const tier = q.tier === "RED" ? "serious" : q.tier === "MATERIAL" ? "material or serious" : null;
  if (parts.length === 0) return tier ? `${tier} filings` : "watched filings and periodic reports";
  return `${parts.join(" or ")} filings${tier ? `, ${tier} only` : ""}`;
}

/** "1 watched filings…" → "1 watched filing…" (the first "filings" only). */
const counted = (n: number, what: string) => `${n} ${n === 1 ? what.replace(/\bfilings\b/, "filing") : what}`;

function searchNotes(res: FilingResults, market: { unlisted: number; alreadyCovered: number }): string[] {
  const notes: string[] = [];
  const left: string[] = [];
  if (res.dropped.amended) left.push(`${res.dropped.amended} amendments`);
  if (res.dropped.notTheItem) left.push(`${res.dropped.notTheItem} that only mentioned the item`);
  if (res.dropped.belowTier) left.push(`${res.dropped.belowTier} below the tier`);
  if (market.unlisted) left.push(`${market.unlisted} OTC or unlisted`);
  if (market.alreadyCovered) left.push(`${market.alreadyCovered} you already cover`);
  if (left.length) notes.push(`EDGAR matched ${res.matched}; left out ${left.join(", ")}.`);
  if (res.truncated) {
    notes.push(
      "EDGAR had more than this search reads — the oldest filings in the window weren't seen. Narrow the window or the forms to see them.",
    );
  }
  if (res.unknownTickers.length) notes.push(`Not on SEC's company list: ${res.unknownTickers.join(", ")}.`);
  return notes;
}

function words(text: string, extra: Record<string, unknown> = {}) {
  return {
    summary: text,
    data: { items: [{ kind: "generic" as const, text }], filings: [] as FilingRow[], count: 0, ...extra },
    sources: [] as Array<{ provider: string; title: string; url: string }>,
  };
}

/**
 * One filing's text. The words go in `data.text`; the rows say what was read,
 * what was left out, and what else the filing holds — so a cut or a pointer
 * to a press release is never something the reader has to notice on its own.
 */
function readResult(r: FilingReadResult) {
  if (!r.ok) {
    const text = `Filing not read — ${r.error} Nothing was read, so nothing can be said about what it contains.`;
    return {
      summary: text,
      data: { items: [{ kind: "generic" as const, text }], error: r.error },
      sources: [] as Array<{ provider: string; title: string; url: string }>,
    };
  }
  const n = (x: number) => x.toLocaleString("en-US");
  const rootForm = r.filing.form.replace(/\/A$/, "");
  const what = describeFilingEvent({ form: r.filing.form, rootForm, items: r.filing.items });
  const doc = r.document.isPressRelease
    ? `its press-release exhibit (${r.document.type})`
    : r.document.type && r.document.type !== r.filing.form
      ? `its ${r.document.type} exhibit`
      : `the ${r.filing.form} itself`;
  const header =
    `${r.filing.company} ${what}, filed ${r.filing.filedDate ?? "on a date EDGAR didn't give"}. ` +
    `Read ${doc}: ${n(r.shown)} characters, in data.text.`;

  const notes: string[] = [];
  if (r.sections.length) {
    notes.push(
      `Sections: ${r.sections.map((s) => `Item ${s.item} (${s.name})`).join(", ")}. Cover page and signature block left out.`,
    );
  }
  if (r.cut) {
    notes.push(`Cut at ${n(r.shown)} of ${n(r.total)} characters — the rest of this document was not read.`);
  }
  const release = r.others.find((o) => o.isPressRelease);
  if (release && !r.document.isPressRelease) {
    notes.push(`Not read: its press-release exhibit (${release.type}) — read it with part:"press_release".`);
  }
  const rest = r.others.filter((o) => o !== release);
  if (rest.length) {
    notes.push(`Also in this filing, not read: ${rest.map((o) => `${o.type}${o.description ? ` (${o.description})` : ""} ${o.url}`).join("; ")}.`);
  }

  return {
    summary: [header, ...notes].join(" "),
    data: {
      items: [header, ...notes].map((text) => ({ kind: "generic" as const, text })),
      filing: r.filing,
      document: r.document,
      sections: r.sections,
      text: r.text,
      shown: r.shown,
      total: r.total,
      truncated: r.cut,
      otherDocuments: r.others,
    },
    sources: [
      {
        provider: "SEC EDGAR",
        title: `${r.filing.company} ${r.filing.form} ${r.filing.filedDate ?? ""} — ${r.document.type || r.document.name}`.replace(/\s+—/, " —"),
        url: r.document.url,
      },
    ],
  };
}

/** A table cell that is only a figure ("$", "88,260", "(", "12.5 %"): a filing's table can put each cell on its own line. */
const FIGURE_CELL = /^[\s$€£¥()\-–—,.%\d]+$/;

/**
 * The lines of a text that hold a phrase (any case), each cut around it to FIND_LINE_CHARS, the first FIND_LINES
 * of them, and how many there were. A table row whose cells come one a line (CGEM's 10-Q: "Cash and cash
 * equivalents", "$", "88,260", "$", "88,332") is read as one line, its figures after its label.
 */
export function linesWith(text: string, phrase: string): { lines: string[]; total: number } {
  const want = phrase.toLowerCase();
  const rows = text.split("\n");
  const all: string[] = [];
  rows.forEach((l, i) => {
    if (!l.toLowerCase().includes(want)) return;
    const cells: string[] = [];
    for (let k = i + 1; k < rows.length && cells.length < 8 && FIGURE_CELL.test(rows[k]); k++) cells.push(rows[k].trim());
    all.push(cells.length ? `${l} ${cells.join(" ")}` : l);
  });
  const lines = all.slice(0, FIND_LINES).map((l) => {
    const line = l.replace(/\s+/g, " ").trim();
    if (line.length <= FIND_LINE_CHARS) return line;
    const at = Math.max(0, line.toLowerCase().indexOf(want) - FIND_LINE_CHARS / 4);
    return `${at > 0 ? "…" : ""}${line.slice(at, at + FIND_LINE_CHARS).trim()}…`;
  });
  return { lines, total: all.length };
}

/**
 * Each stock's newest filing of the forms asked, read whole, and the lines
 * that hold the phrase: what a search and a read a stock did in two calls each.
 * The model reads the text; the screen gets a row a stock with its link.
 */
async function findResult(source: SecFilingsSource, q: { symbols: string[]; forms: string[]; phrase: string }) {
  const symbols = [...new Set(q.symbols.map((t) => t.toUpperCase()))];
  if (!symbols.length || !q.forms.length) {
    return words(`find needs the stocks (symbols) and the form to read (forms, e.g. ["10-Q", "10-K"]) beside the phrase.`);
  }
  const forms = q.forms.map((f) => f.toUpperCase());
  const res = await source.search({ tickers: symbols, forms, days: FIND_DAYS, now: source.now(), defaultForms: SYMBOL_FILING_FORMS, includeAmendments: false });
  if (res.error) return words(`SEC filings unavailable — ${res.error}. Nothing was read, so nothing was found or not found.`, { error: res.error });
  const what = forms.join(" or ");
  const blocks = await Promise.all(
    symbols.map(async (T) => {
      const newest = res.filings.find((f) => f.ticker === T);
      if (!newest) {
        const unknown = res.unknownTickers.includes(T);
        return { T, text: unknown ? `${T}: not on SEC's company list.` : `${T}: no ${what} in the last ${FIND_DAYS} days.`, url: null as string | null, date: null as string | null };
      }
      const eightK = /^8-K/i.test(newest.form);
      let read = await source.read({ ref: newest.url, part: eightK ? "press_release" : "filing", whole: true });
      if (!read.ok && eightK) read = await source.read({ ref: newest.url, part: "filing", whole: true });
      const head = `${T} ${newest.form} filed ${newest.filedDate}`;
      if (!read.ok) return { T, text: `${head}: not read — ${read.error}`, url: newest.url, date: newest.filedDate };
      const { lines, total } = linesWith(read.text, q.phrase);
      const body = lines.length
        ? `${head}, ${total} line${total === 1 ? "" : "s"} with "${q.phrase}"${total > lines.length ? `, the first ${lines.length}` : ""}:\n${lines.map((l) => `  ${l}`).join("\n")}`
        : `${head}: no line with "${q.phrase}" in its ${read.total.toLocaleString("en-US")} characters.`;
      return { T, text: body, url: read.document.url, date: newest.filedDate };
    }),
  );
  const header = `"${q.phrase}" in the newest ${what} of ${symbols.map((t) => `$${t}`).join(", ")}.`;
  const text = [header, ...blocks.map((b) => b.text)].join("\n\n");
  return {
    summary: text,
    data: {
      text,
      items: [
        { kind: "generic" as const, text: header },
        ...blocks.map((b) => ({ kind: "ticker" as const, ticker: b.T, tag: b.date ?? "none", text: b.text.split("\n").slice(1).join(" ").trim() || b.text })),
      ],
      found: blocks.map((b) => ({ ticker: b.T, filed: b.date, url: b.url })),
    },
    sources: blocks.flatMap((b) => (b.url ? [{ provider: "SEC EDGAR", title: `${b.T} ${what} ${b.date ?? ""}`.trim(), url: b.url }] : [])),
  };
}

interface FilingRow {
  ticker: string;
  company: string;
  exchange: string | null;
  type: string;
  date: string;
  description: string;
  items: string[];
  tier: SecFiling["tier"];
  /** Others named on the filing — for a 13D, who took the stake. */
  filers: string[];
  url: string;
}

const toRow = (f: FoundFiling): FilingRow => ({
  ticker: f.ticker,
  company: f.companyName,
  exchange: f.exchange,
  type: f.form,
  date: f.filedDate,
  description: describeFilingEvent(f),
  items: f.items,
  tier: f.tier,
  filers: f.filers,
  url: f.url,
});

type Item = { kind: "generic"; text: string } | { kind: "ticker"; ticker: string; tag: string; text: string };

function listResult(
  filings: FoundFiling[],
  o: { days: number; where: string; what: string; notes: string[]; scope: Scope },
) {
  const serious = filings.filter((f) => f.tier !== "CONTEXT");
  const header = filings.length
    ? `${counted(filings.length, o.what)} on ${o.where} in the last ${o.days} days` +
      (serious.length && serious.length < filings.length ? `, ${serious.length} serious or material.` : ".")
    : `No ${o.what} on ${o.where} in the last ${o.days} days.`;
  const oneCompany = o.scope === "company" && new Set(filings.map((f) => f.ticker)).size <= 1;
  const items: Item[] = [
    { kind: "generic", text: header },
    ...o.notes.map((text) => ({ kind: "generic" as const, text })),
    ...filings.slice(0, VISIBLE_CAP).map((f) => ({
      kind: "ticker" as const,
      ticker: f.ticker,
      tag: f.filedDate,
      text:
        `${describeFilingEvent(f)} · ${TIER_WORD[f.tier]}` +
        (f.rootForm === "SCHEDULE 13D" && f.filers.length ? ` · ${f.filers.join(", ")}` : "") +
        (oneCompany ? "" : ` — ${f.companyName}`),
    })),
  ];
  if (filings.length > VISIBLE_CAP) {
    items.push({ kind: "generic", text: `… and ${filings.length - VISIBLE_CAP} more (data.filings has up to ${DATA_CAP}).` });
  }
  return {
    summary: [header, ...o.notes].join(" "),
    data: { items, filings: filings.slice(0, DATA_CAP).map(toRow), count: filings.length },
    sources: [
      { provider: "SEC EDGAR", title: "EDGAR full-text search", url: "https://efts.sec.gov/LATEST/search-index" },
      ...serious.slice(0, 5).map((f) => ({ provider: "SEC EDGAR", title: `${f.ticker} ${describeFilingEvent(f)}`, url: f.url })),
    ],
  };
}

interface StakeRow {
  ticker: string;
  company: string;
  exchange: string | null;
  /** Newest first. */
  stakes: Array<{ date: string; holders: string[]; url: string; accession: string }>;
}

/**
 * New activist stakes, one row per company — two holders arriving in the
 * same window rank above one — then newest first.
 */
export function groupStakes(filings: FoundFiling[]): StakeRow[] {
  const byTicker = new Map<string, StakeRow>();
  for (const f of filings) {
    if (f.rootForm !== "SCHEDULE 13D") continue;
    const row = byTicker.get(f.ticker) ?? { ticker: f.ticker, company: f.companyName, exchange: f.exchange, stakes: [] };
    row.stakes.push({ date: f.filedDate, holders: f.filers, url: f.url, accession: f.accession });
    byTicker.set(f.ticker, row);
  }
  return [...byTicker.values()].sort(
    (a, b) => b.stakes.length - a.stakes.length || b.stakes[0].date.localeCompare(a.stakes[0].date),
  );
}

function stakeResult(filings: FoundFiling[], o: { days: number; where: string; notes: string[] }) {
  const rows = groupStakes(filings);
  const header =
    `${rows.length} compan${rows.length === 1 ? "y" : "ies"} with a new activist stake (13D) in the last ${o.days} days, ` +
    `on ${o.where}.`;
  const items: Item[] = [
    { kind: "generic", text: header },
    ...o.notes.map((text) => ({ kind: "generic" as const, text })),
  ];
  for (const r of rows.slice(0, VISIBLE_CAP)) {
    const holders = [...new Set(r.stakes.flatMap((s) => s.holders))];
    items.push({
      kind: "ticker",
      ticker: r.ticker,
      tag: r.stakes[0].date,
      text:
        `${holders.length ? holders.join(", ") : "A holder"} took a 5%+ stake` +
        `${r.stakes.length > 1 ? ` (${r.stakes.length} new stakes)` : ""} — ${r.company}, ${r.exchange}`,
    });
  }
  if (rows.length > VISIBLE_CAP) {
    items.push({ kind: "generic", text: `… and ${rows.length - VISIBLE_CAP} more (data.rows has them all).` });
  }
  return {
    summary: [header, ...o.notes].join(" "),
    data: { items, rows, filings: filings.slice(0, DATA_CAP).map(toRow), count: rows.length },
    sources: [
      {
        provider: "SEC EDGAR",
        title: "EDGAR full-text search — SCHEDULE 13D",
        url: "https://efts.sec.gov/LATEST/search-index?forms=SCHEDULE%2013D",
      },
    ],
  };
}
