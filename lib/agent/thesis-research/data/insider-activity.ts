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
}

/**
 * The raw Form 4 XML. The submissions index names each filing's primary
 * document under the folder SEC renders it from (`xslF345X06/…xml`); the
 * filing's own XML is the same name at the accession's root. The old route,
 * `{accession}-index.json`, answers with an HTML page now, so every filing
 * read as empty and the tool reported no transactions at all (93 of 96
 * Writer requests, Nov 17 to Dec 1).
 */
export function form4XmlUrl(cik: string, accession: string, primaryDocument: string): string {
  const doc = primaryDocument.split("/").pop() ?? primaryDocument;
  return `https://www.sec.gov/Archives/edgar/data/${parseInt(cik, 10)}/${accession.replace(/-/g, "")}/${doc}`;
}

/**
 * The open-market purchases (code P) and sales (code S) in one Form 4.
 * Every other code is left out: an award or grant (A), an option exercise
 * (M), a conversion (C), shares withheld for tax (F) and a gift (G) are not
 * an insider buying or selling with their own money. Pure.
 */
export function form4Transactions(xml: string): Form4Summary[] {
  const nameMatch = xml.match(/<rptOwnerName>([^<]+)<\/rptOwnerName>/);
  const insider = nameMatch?.[1]?.trim() ?? "Unknown insider";
  const titleMatch = xml.match(/<officerTitle>([^<]+)<\/officerTitle>/);
  let role = titleMatch?.[1]?.trim() ?? "Insider";
  if (/<isDirector>(1|true)<\/isDirector>/.test(xml) && !titleMatch) role = "Director";
  if (/<isTenPercentOwner>(1|true)<\/isTenPercentOwner>/.test(xml) && !titleMatch) role = "10% Owner";

  const txns: Form4Summary[] = [];
  for (const block of xml.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []) {
    const code = block.match(/<transactionCode>([^<]+)<\/transactionCode>/)?.[1]?.trim() ?? "";
    const side = code === "P" ? "BUY" : code === "S" ? "SELL" : null;
    if (!side) continue;
    const date = block.match(/<transactionDate>\s*<value>([^<]+)<\/value>/)?.[1]?.trim();
    const shares = parseFloat(block.match(/<transactionShares>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    const price = parseFloat(block.match(/<transactionPricePerShare>\s*<value>([\d.]+)<\/value>/)?.[1] ?? "");
    if (date && Number.isFinite(shares) && shares > 0 && Number.isFinite(price)) {
      txns.push({ date: date.slice(0, 10), insider, role, side, shares, avgPrice: price, value: shares * price });
    }
  }
  return txns;
}

/** One filing's purchases and sales; null when it couldn't be read. */
async function readForm4(cik: string, accession: string, primaryDocument: string): Promise<Form4Summary[] | null> {
  try {
    const res = await fetch(form4XmlUrl(cik, accession, primaryDocument), {
      headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/xml" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    return xml.includes("<ownershipDocument") ? form4Transactions(xml) : null;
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
    const form4s: { date: string; accession: string; doc: string }[] = [];
    const MAX_FORM4_PARSE = 20;
    for (let i = 0; i < forms.length && form4s.length < MAX_FORM4_PARSE; i++) {
      if (forms[i] !== "4" && forms[i] !== "4/A") continue;
      if (dates[i] < cutoff) break; // filings are in desc order; once we're past the window, stop.
      if (!accs[i] || !docs[i]) continue;
      form4s.push({ date: dates[i], accession: accs[i], doc: docs[i] });
    }

    const txnArrays = await Promise.all(form4s.map((f) => readForm4(cik, f.accession, f.doc)));
    // Filings that couldn't be read are not "no transactions": with none read, the read failed.
    if (form4s.length > 0 && txnArrays.every((t) => t == null)) {
      throw new Error(`none of its ${form4s.length} Form 4 filings could be read`);
    }
    const recentTxns = txnArrays.flatMap((t) => t ?? []);

    // Rollups.
    const totalTxns = recentTxns.length;
    let netValue = 0;
    for (const t of recentTxns) netValue += t.side === "BUY" ? t.value : -t.value;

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
      totalTxns,
      topInsiders,
      recentTxns: recentTxns
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 25),
    };
  } catch (err) {
    console.warn(`[insider] ${T}: ${err instanceof Error ? err.message : "SEC error"}`);
    return null;
  }
}
