/**
 * Insider buying and selling, an SEC EDGAR Form 4 rollup of the last 90 days,
 * read for the Writer's data block before it writes (pull-data.ts). A loader,
 * not a tool: no agent looks it up (expert review 4.4-1).
 *
 * Surfaces the named-executive insider transactions that back the thesis
 * 'Insider Activity' section. Pure LLM "significant insider selling" claims
 * with no specific names or dollar amounts get to be replaced by real data:
 * who sold, when, how much, what % of holdings, vs the 6-month pattern.
 *
 * Uses SEC EDGAR Form 4 directly (free, no key required). The User-Agent
 * and the day-cached company list come from lib/market-data/sec-filings.
 * Only open-market purchases (P) and sales (S) count, the same line
 * lib/market-data/insider-cluster.ts draws on Finnhub's rows.
 */

import { loadCompanyList, loadRecentFilings, secUserAgent } from "@/lib/market-data/sec-filings";
import { form4Owners, form4XmlUrl } from "@/lib/market-data/form4";

export { form4XmlUrl };

const SEC_USER_AGENT = secUserAgent();

/** The company's CIK, off SEC's day-cached company list. */
async function getCIK(ticker: string): Promise<string | null> {
  return (await loadCompanyList())?.byTicker.get(ticker.toUpperCase())?.cik ?? null;
}

interface Form4Summary {
  date: string;
  insider: string;
  role: string;
  side: "BUY" | "SELL";
  shares: number;
  avgPrice: number;
  value: number;
  /** Made under a trading plan set in advance (Rule 10b5-1): the row's own footnote says so, or the form's box does with no footnote saying which. */
  planned?: true;
}

/**
 * The open-market purchases (code P) and sales (code S) in one Form 4.
 * Every other code is left out: an award or grant (A), an option exercise
 * (M), a conversion (C), shares withheld for tax (F) and a gift (G) are not
 * an insider buying or selling with their own money.
 *
 * A trade made under a 10b5-1 plan, set months ahead, is marked: a trader reads it
 * as noise beside a sale the insider chose that day (gap g-insider-planned-sale).
 * The plan is named in a footnote on the row ("pursuant to a 10b5-1 plan adopted
 * on July 6, 2026"), and since 2023 in a box on the form; with the box ticked and
 * no footnote naming the plan, every row is taken as the plan's, except one whose
 * footnote says it was not (a plan "terminated", a sale "not made pursuant to" one). Pure.
 */
export function form4Transactions(xml: string): Form4Summary[] {
  // The first reporting owner names the filing; its role is the Form 4's own words (lib/market-data/form4.ts).
  const first = form4Owners(xml)[0];
  const insider = first?.name ?? "Unknown insider";
  const role = first?.role ?? "Insider";
  const footnotes = [...xml.matchAll(/<footnote id="([^"]+)">([\s\S]*?)<\/footnote>/g)];
  const planNotes = new Set(footnotes.filter((m) => PLAN.test(m[2]) && !NOT_PLAN.test(m[2])).map((m) => m[1]));
  const notPlanNotes = new Set(footnotes.filter((m) => NOT_PLAN.test(m[2])).map((m) => m[1]));
  const boxTicked = /<aff10b5One>\s*(1|true)\s*<\/aff10b5One>/.test(xml);

  const txns: Form4Summary[] = [];
  for (const block of xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []) {
    const code = block.match(/<transactionCode>([^<]+)<\/transactionCode>/)?.[1]?.trim() ?? "";
    const side = code === "P" ? "BUY" : code === "S" ? "SELL" : null;
    if (!side) continue;
    const date = block.match(/<transactionDate>\s*<value>([^<]+)<\/value>/)?.[1]?.trim();
    const shares = parseFloat(block.match(/<transactionShares>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    const price = parseFloat(block.match(/<transactionPricePerShare>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    if (date && Number.isFinite(shares) && shares > 0 && Number.isFinite(price)) {
      const notes = [...block.matchAll(/<footnoteId id="([^"]+)"/g)].map((m) => m[1]);
      const planned = planNotes.size > 0 ? notes.some((n) => planNotes.has(n)) : boxTicked && !notes.some((n) => notPlanNotes.has(n));
      txns.push({ date: date.slice(0, 10), insider, role, side, shares, avgPrice: price, value: shares * price, ...(planned ? { planned: true as const } : {}) });
    }
  }
  return txns;
}

/** A footnote that names a trading plan set in advance. */
const PLAN = /10b5-?1|trading plan/i;
/** A footnote that says a trade was not the plan's: "not made pursuant to a Rule 10b5-1 plan", a plan that "was terminated", a sale that was "discretionary". */
const NOT_PLAN = /\bnot\b[^.]*?(10b5-?1|trading plan|pursuant)|\b(was|were|been)\s+terminated\b|\bdiscretionary\b/i;

/** What a filing says of itself: its reporting owner, and for an amendment (4/A) the day the filing it corrects was filed and whether it restates the trades. Pure. */
export function form4Header(xml: string): { ownerCik: string | null; amends: string | null; restatesTrades: boolean } {
  return {
    ownerCik: xml.match(/<rptOwnerCik>\s*([^<\s]+)\s*<\/rptOwnerCik>/)?.[1] ?? null,
    amends: /<documentType>\s*4\/A\s*<\/documentType>/.test(xml) ? (xml.match(/<dateOfOriginalSubmission>\s*([\d-]{10})/)?.[1] ?? null) : null,
    restatesTrades: /<(nonDerivativeTransaction|derivativeTransaction)>/.test(xml),
  };
}

/** Each trade row's day and share count, whatever its code: what an amendment's row is matched on. Pure. */
function rowKeys(xml: string): string[] {
  return (xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []).flatMap((b) => {
    const date = b.match(/<transactionDate>\s*<value>([^<]+)<\/value>/)?.[1]?.trim();
    const shares = parseFloat(b.match(/<transactionShares>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    return date && Number.isFinite(shares) ? [`${date.slice(0, 10)}|${shares}`] : [];
  });
}

/**
 * Each filing's trades, with every amendment's rows in place of the rows they correct (gap
 * g-insider-amended-form4): a 4/A restates the rows it corrects, so summing both counted them twice, and
 * an original's wrong code stayed counted (CrowdStrike, Oct 19, 2026: a director's grant first filed as an
 * open-market sale). The original is the same owner's Form 4 filed on the day the 4/A names, or an earlier
 * 4/A of it; a row it restates is one of the same trade day and share count, whatever its code, and only
 * that row is dropped: the original's other rows stay, and a 4/A whose rows match none (a row added, a
 * footnote fixed) drops nothing. Pure.
 */
export function withAmendments(filings: Array<{ form: string; filed: string; xml: string | null }>): Form4Summary[][] {
  const read = filings.map((f) => (f.xml ? { form: f.form, filed: f.filed, xml: f.xml, header: form4Header(f.xml) } : null));
  const out = read.map((f) => (f ? form4Transactions(f.xml) : []));
  // Oldest amendment first, so a later one corrects an earlier one too (filings come newest first: on a tie, the later index is older).
  const amendments = read
    .map((f, i) => ({ f, i }))
    .filter((x): x is { f: NonNullable<typeof x.f>; i: number } => !!x.f?.header.amends)
    .sort((a, b) => a.f.filed.localeCompare(b.f.filed) || b.i - a.i);
  const done: number[] = [];
  for (const { f: a, i } of amendments) {
    const left = new Map<string, number>();
    for (const k of rowKeys(a.xml)) left.set(k, (left.get(k) ?? 0) + 1);
    // What it corrects: an earlier amendment of the same filing (newest first), then the original.
    const targets = [
      ...done.slice().reverse().filter((j) => read[j]!.header.ownerCik === a.header.ownerCik && read[j]!.header.amends === a.header.amends),
      ...read.flatMap((g, j) => (g && g.form === "4" && g.filed === a.header.amends && g.header.ownerCik === a.header.ownerCik ? [j] : [])),
    ];
    for (const j of targets) {
      out[j] = out[j].filter((t) => {
        const k = `${t.date}|${t.shares}`;
        const n = left.get(k) ?? 0;
        if (n === 0) return true;
        left.set(k, n - 1);
        return false;
      });
    }
    done.push(i);
  }
  return out;
}

/**
 * One person's fills on one day, one side, as one line: their shares and dollars summed, the price their
 * average, and how many fills (expert review F2-5: Nvidia, Dec 4, one officer's sale read as ten lines, ten
 * sellers to a reader). A line already netted keeps its count. In the order given. Pure.
 */
export function insiderDays<T extends { date: string; insider: string; side: string; shares: number; value: number; avgPrice: number; count?: number; planned?: true }>(
  txns: T[],
): (T & { count: number })[] {
  const byKey = new Map<string, T & { count: number }>();
  for (const t of txns) {
    // A day's trades on a plan and the ones chosen that day are two lines: they read differently.
    const key = `${t.date}|${t.insider}|${t.side}|${t.planned ? "plan" : ""}`;
    const had = byKey.get(key);
    if (!had) {
      byKey.set(key, { ...t, count: t.count ?? 1 });
      continue;
    }
    const shares = had.shares + t.shares;
    const value = had.value + t.value;
    byKey.set(key, { ...had, shares, value, avgPrice: shares > 0 ? value / shares : had.avgPrice, count: had.count + (t.count ?? 1) });
  }
  return [...byKey.values()];
}

/** One filing's XML; null when it couldn't be read. */
async function readForm4(cik: string, accession: string, primaryDocument: string): Promise<string | null> {
  try {
    const res = await fetch(form4XmlUrl(cik, accession, primaryDocument), {
      headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/xml" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    return xml.includes("<ownershipDocument") ? xml : null;
  } catch {
    return null;
  }
}

/**
 * Open-market buying and selling by insiders over the last `days` (90 by
 * default), for the Writer's data block. Null when EDGAR couldn't be read, so
 * the block says "unavailable", never "no transactions".
 */
export async function loadInsiderActivity(ticker: string, days = 90) {
  const T = ticker.toUpperCase();

  const cik = await getCIK(T);
  if (!cik) {
    console.warn(`[insider] ${T}: no CIK on SEC EDGAR.`);
    return null;
  }

  try {
    const recent = await loadRecentFilings(cik);

    const forms = recent.form ?? [];
    const dates = recent.filingDate ?? [];
    const accs = recent.accessionNumber ?? [];
    const docs = recent.primaryDocument ?? [];
    const cutoff = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);

    // Form 4 filings within the window. Cap at 20 to keep parse cost bounded.
    const form4s: { form: string; date: string; accession: string; doc: string }[] = [];
    const MAX_FORM4_PARSE = 20;
    for (let i = 0; i < forms.length && form4s.length < MAX_FORM4_PARSE; i++) {
      if (forms[i] !== "4" && forms[i] !== "4/A") continue;
      if (dates[i] < cutoff) break; // filings are in desc order; once we're past the window, stop.
      if (!accs[i] || !docs[i]) continue;
      form4s.push({ form: forms[i], date: dates[i], accession: accs[i], doc: docs[i] });
    }

    const xmls = await Promise.all(form4s.map((f) => readForm4(cik, f.accession, f.doc)));
    // Filings that couldn't be read are not "no transactions": with none read, the read failed.
    if (form4s.length > 0 && xmls.every((x) => x == null)) {
      throw new Error(`none of its ${form4s.length} Form 4 filings could be read`);
    }
    const recentTxns = withAmendments(form4s.map((f, i) => ({ form: f.form, filed: f.date, xml: xmls[i] }))).flat();

    // Rollups.
    const totalTxns = recentTxns.length;
    let netValue = 0;
    let plannedValue = 0;
    for (const t of recentTxns) {
      const v = t.side === "BUY" ? t.value : -t.value;
      netValue += v;
      if (t.planned) plannedValue += v;
    }

    const netDirection: "BUYING" | "SELLING" | "MIXED" | "FLAT" =
      totalTxns === 0
        ? "FLAT"
        : Math.abs(netValue) < 50_000
          ? "MIXED"
          : netValue > 0
            ? "BUYING"
            : "SELLING";

    const byInsider = new Map<
      string,
      { name: string; role: string; netValue: number; netShares: number; txnCount: number }
    >();
    for (const t of recentTxns) {
      const key = `${t.insider}|${t.role}`;
      const existing = byInsider.get(key) ?? {
        name: t.insider,
        role: t.role,
        netValue: 0,
        netShares: 0,
        txnCount: 0,
      };
      existing.netValue += t.side === "BUY" ? t.value : -t.value;
      existing.netShares += t.side === "BUY" ? t.shares : -t.shares;
      existing.txnCount += 1;
      byInsider.set(key, existing);
    }
    const topInsiders = Array.from(byInsider.values())
      .sort((a, b) => Math.abs(b.netValue) - Math.abs(a.netValue))
      .slice(0, 5);

    return {
      ticker: T,
      windowDays: days,
      netDirection,
      netValue,
      // How much of the net was on plans set in advance: the net line says it, so a planned sale isn't read as one chosen that day.
      plannedValue,
      totalTxns,
      topInsiders,
      // Each person's day netted first, then the newest 25 kept: a day the cut straddled read short (NVDA, 27 fills).
      recentTxns: insiderDays(recentTxns.slice().sort((a, b) => b.date.localeCompare(a.date))).slice(0, 25),
    };
  } catch (err) {
    console.warn(`[insider] ${T}: ${err instanceof Error ? err.message : "SEC error"}`);
    return null;
  }
}
