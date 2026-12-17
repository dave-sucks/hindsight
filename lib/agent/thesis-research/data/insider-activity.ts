/**
 * Insider buying and selling, an SEC EDGAR Form 4 rollup of the last 90 days,
 * read for the Writer's data block before it writes (get_stocks in full, lib/agent/tools/get-stock-data.ts). A loader,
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

/** One trade row of a Form 4, whatever its code: its day, share count and code, and as a purchase or sale its summary (null for any other code). */
interface Form4Row {
  date: string;
  shares: number;
  code: string;
  trade: Form4Summary | null;
}

/**
 * Every trade row in one Form 4, in order; a purchase (code P) or sale (code S) carries its summary.
 * Every other code is no trade: an award or grant (A), an option exercise (M), a conversion (C), shares
 * withheld for tax (F) and a gift (G) are not an insider buying or selling with their own money.
 *
 * A trade made under a 10b5-1 plan, set months ahead, is marked: a trader reads it
 * as noise beside a sale the insider chose that day (gap g-insider-planned-sale).
 * The plan is named in a footnote on the row ("pursuant to a 10b5-1 plan adopted
 * on July 6, 2026"), and since 2023 in a box on the form; with the box ticked and
 * no footnote naming the plan, every row is taken as the plan's, except one whose
 * footnote says otherwise. Each footnote is read whole (planSaid): it says the
 * trade was the plan's only in so many words, and a row that cites any footnote
 * saying otherwise is chosen, whatever else it cites. Reading a planned sale as
 * chosen is the safe side. Pure.
 */
function form4Rows(xml: string): Form4Row[] {
  // The first reporting owner names the filing; its role is the Form 4's own words (lib/market-data/form4.ts).
  const first = form4Owners(xml)[0];
  const insider = first?.name ?? "Unknown insider";
  const role = first?.role ?? "Insider";
  const footnotes = [...xml.matchAll(/<footnote id="([^"]+)">([\s\S]*?)<\/footnote>/g)].map((m) => ({ id: m[1], said: planSaid(m[2]) }));
  const saidOf = new Map(footnotes.map((f) => [f.id, f.said]));
  const anyPlanNote = footnotes.some((f) => f.said === "plan");
  const boxTicked = /<aff10b5One>\s*(1|true)\s*<\/aff10b5One>/.test(xml);

  const rows: Form4Row[] = [];
  for (const block of xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []) {
    const code = block.match(/<transactionCode>([^<]+)<\/transactionCode>/)?.[1]?.trim() ?? "";
    const date = block.match(/<transactionDate>\s*<value>([^<]+)<\/value>/)?.[1]?.trim();
    const shares = parseFloat(block.match(/<transactionShares>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    if (!date || !Number.isFinite(shares)) continue;
    const side = code === "P" ? "BUY" : code === "S" ? "SELL" : null;
    const price = parseFloat(block.match(/<transactionPricePerShare>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    let trade: Form4Summary | null = null;
    if (side && shares > 0 && Number.isFinite(price)) {
      const notes = [...block.matchAll(/<footnoteId id="([^"]+)"/g)].map((m) => m[1]);
      const said = notes.map((n) => saidOf.get(n) ?? null);
      // A footnote that says the trade was chosen wins; then one that says it was the plan's; then, on a form whose
      // footnotes name no plan, the box.
      const planned = said.includes("not") ? false : said.includes("plan") ? true : !anyPlanNote && boxTicked;
      trade = { date: date.slice(0, 10), insider, role, side, shares, avgPrice: price, value: shares * price, ...(planned ? { planned: true as const } : {}) };
    }
    rows.push({ date: date.slice(0, 10), shares, code, trade });
  }
  return rows;
}

/** The open-market purchases (code P) and sales (code S) in one Form 4 (form4Rows). Pure. */
export function form4Transactions(xml: string): Form4Summary[] {
  return form4Rows(xml).flatMap((r) => (r.trade ? [r.trade] : []));
}

/** A trading plan by its own name: the rule in any spelling ("10b5-1", "10b-5-1", a non-breaking hyphen) or "trading plan". */
const TRADING_PLAN = /10b|trading plan/i;
/** The trade said to be made on a trading plan: pursuant to, under or in accordance with one, in the same sentence. */
const ON_A_PLAN = /\b(?:pursuant to|under|in accordance with)\b[^.;]{0,80}?(?:10b|trading plan)/i;
/**
 * Any negation, once "non-discretionary" is taken out: no, none, not, n't, never, neither, nor, without, outside,
 * other than, expir-, terminat-, prior to, before, rather than, instead of, unrelated, separately, separate from,
 * independent-, ended, cancel-, revok-, discretion-, excluded from, apart from, lapsed, withdr-, suspend-, completed,
 * exceed- the shares (or the number of shares), after the term. Some are whole words on purpose, since a plan
 * footnote's ordinary boilerplate uses the wider stem: "each separate price", "excludes brokerage commissions", "the
 * lapse of restrictions", "upon completion of the vesting", "the market price exceeded the limit price".
 */
const NEGATION = /\b(?:no|none|not|never|neither|nor|without|outside|other than|expir\w*|terminat\w*|prior to|before|rather than|instead of|unrelated|separately|separate from|independent\w*|ended|cancel\w*|revok\w*|discretion\w*|excluded from|apart from|lapsed|withdr\w*|suspend\w*|completed|exceed\w* the (?:number of )?shares|after the term)\b|n['\u2019]t\b/i;
/**
 * What a footnote says of a plan, read whole. "plan": it says the trade was made pursuant to, under or in
 * accordance with a trading plan by its own name, and has no negation. "not": any other footnote that mentions
 * the rule, a trading plan or discretion ("This was not a non-discretionary sale", "excluded from the trading
 * plan"), or that mentions any plan and has a negation ("not made under the reporting person's stock sale plan").
 * null: anything else, a company's own plan with no negation included ("RSUs granted under the Company's 2020
 * Plan"), and the box decides.
 *
 * Accepted misses, a planned sale read as chosen (the safe side): a plan's own "No. 2" or "not modified", a
 * sell-to-cover that "does not represent a discretionary trade", "did not exercise any discretion", a plan
 * footnote that carries boilerplate with "not" ("shall not be deemed an admission") or says the shares came from
 * options "scheduled to expire" (an exercise the same day), a period between
 * "pursuant to" and the plan's name ("pursuant to Smith Capital Partners, L.P.'s Rule 10b5-1 trading plan"), the
 * plan named in one sentence and "made pursuant to it" in the next, a plan named more than 80 characters after
 * "pursuant to", "effected through a Rule 10b5-1 trading plan", a company-plan note with a negation cited on a
 * planned sale's row ("RSUs granted under the Company's 2020 Plan that have not yet vested": the row reads chosen,
 * probably the most common real miss), and "pursuant to a pre-arranged plan adopted on…" with no rule named, which
 * is left to the box.
 *
 * Misses on the other side, a chosen sale read as the plan's: a denial whose negating word is off the list above.
 * The known ones are "except" and "in addition to", left off on purpose because a real plan footnote's boilerplate
 * uses them ("except to the extent of his pecuniary interest"); so "all sales except this one were under a plan"
 * and "in addition to sales under the plan" read as the plan's.
 */
function planSaid(text: string): "plan" | "not" | null {
  const negated = NEGATION.test(text.replace(/\bnon-discretionary\b/gi, " "));
  if (ON_A_PLAN.test(text) && !negated) return "plan";
  if (TRADING_PLAN.test(text) || /discretion/i.test(text) || (/\bplans?\b/i.test(text) && negated)) return "not";
  return null;
}

/** What a filing says of itself: its reporting owner, and for an amendment (4/A) the day the filing it corrects was filed. Pure. */
export function form4Header(xml: string): { ownerCik: string | null; amends: string | null } {
  return {
    ownerCik: xml.match(/<rptOwnerCik>\s*([^<\s]+)\s*<\/rptOwnerCik>/)?.[1] ?? null,
    amends: /<documentType>\s*4\/A\s*<\/documentType>/.test(xml) ? (xml.match(/<dateOfOriginalSubmission>\s*([\d-]{10})/)?.[1] ?? null) : null,
  };
}

/**
 * Each filing's trades, with every amendment's rows in place of the rows they correct (gap
 * g-insider-amended-form4): a 4/A restates the rows it corrects, so summing both counted them twice, and
 * an original's wrong code stayed counted (CrowdStrike, Oct 19, 2026: a director's grant first filed as an
 * open-market sale). The original is the same owner's Form 4 filed on the day the 4/A names, or an earlier
 * 4/A of it. Each of the 4/A's rows, whatever its code, takes the place of one row of the same trade day
 * and share count among all the original's rows: one of its own code first (an exercise restated takes the
 * exercise, never the sale beside it of the same size), then one that is no trade, and a purchase or sale
 * only when nothing else of that day and size is left; the original's other rows stay, and a 4/A whose
 * rows match none (a row added, a footnote fixed) drops nothing.
 *
 * Known gaps, all rare (and the footnote misses planSaid lists): a 4/A that changes a sale's share count or its
 * day counts both versions; a 4/A that adds a row the original left out (a grant) on a sale's day and of its
 * size drops that sale; and a sale beside a tax row (F) of the same size, refiled alone as a gift (G), takes the
 * tax row, so the sale stays counted. Pure.
 */
export function withAmendments(filings: Array<{ form: string; filed: string; xml: string | null }>): Form4Summary[][] {
  const read = filings.map((f) => (f.xml ? { form: f.form, filed: f.filed, xml: f.xml, header: form4Header(f.xml) } : null));
  // Every row of every filing, each still standing until an amendment restates it.
  const rows = read.map((f) => (f ? form4Rows(f.xml).map((r) => ({ ...r, standing: true })) : []));
  // Oldest amendment first, so a later one corrects an earlier one too (filings come newest first: on a tie, the later index is older).
  const amendments = read
    .map((f, i) => ({ f, i }))
    .filter((x): x is { f: NonNullable<typeof x.f>; i: number } => !!x.f?.header.amends)
    .sort((a, b) => a.f.filed.localeCompare(b.f.filed) || b.i - a.i);
  const done: number[] = [];
  for (const { f: a, i } of amendments) {
    // What it corrects: an earlier amendment of the same filing (newest first), then the original.
    const targets = [
      ...done.slice().reverse().filter((j) => read[j]!.header.ownerCik === a.header.ownerCik && read[j]!.header.amends === a.header.amends),
      ...read.flatMap((g, j) => (g && g.form === "4" && g.filed === a.header.amends && g.header.ownerCik === a.header.ownerCik ? [j] : [])),
    ];
    const pool = targets.flatMap((j) => rows[j]);
    for (const r of rows[i]) {
      const same = (x: (typeof pool)[number]) => x.standing && x.date === r.date && x.shares === r.shares;
      // Its own code first; then a row that is no trade; a purchase or sale only when nothing else of that day and size is left.
      const hit = pool.find((x) => same(x) && x.code === r.code) ?? pool.find((x) => same(x) && !x.trade) ?? pool.find(same);
      if (hit) hit.standing = false;
    }
    done.push(i);
  }
  return rows.map((rs) => rs.flatMap((r) => (r.standing && r.trade ? [r.trade] : [])));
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
