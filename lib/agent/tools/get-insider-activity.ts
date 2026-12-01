/**
 * get_insider_activity — SEC EDGAR Form 4 rollup, last 90 days.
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

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { loadCompanyList, secUserAgent } from "@/lib/market-data/sec-filings";

const SEC_USER_AGENT = secUserAgent();

/** The company's CIK, off SEC's day-cached company list. */
async function getCIK(ticker: string): Promise<string | null> {
  return (await loadCompanyList())?.byTicker.get(ticker.toUpperCase())?.cik ?? null;
}

interface SecForm4Index {
  filings?: {
    recent?: {
      form?: string[];
      filingDate?: string[];
      accessionNumber?: string[];
      primaryDocument?: string[];
    };
  };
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

export const getInsiderActivity = defineTool({
  description:
    "Get insider buying and selling (SEC Form 4) for a stock over the last 90 days (default): " +
    "open-market purchases and sales only, never grants, option exercises or shares withheld for tax. " +
    "Returns named insiders, their roles, each purchase or sale (shares/price/value) " +
    "and a net-direction rollup. Backs the thesis 'Insider Activity' section.",
  schema: z.object({
    ticker: z.string().describe("Stock ticker symbol, e.g. AAPL"),
    window_days: z
      .number()
      .int()
      .positive()
      .max(180)
      .optional()
      .describe("How many days back to scan (default 90)."),
  }),
  ui: "tool-ui" as const,
  groupId: "Researching",

  progressLabel: (args) => `Pulling $${args.ticker.toUpperCase()}'s insider activity`,

  execute: async ({ ticker, window_days }) => {
    const T = ticker.toUpperCase();
    const days = window_days ?? 90;

    const cik = await getCIK(T);
    if (!cik) {
      return {
        summary: `$${T} insider activity — no CIK found on SEC EDGAR.`,
        data: {
          ticker: T,
          windowDays: days,
          netDirection: "FLAT" as const,
          netValue: 0,
          totalTxns: 0,
          topInsiders: [],
          recentTxns: [],
          items: [{ kind: "ticker" as const, ticker: T, tag: "no data", text: "CIK not found on EDGAR." }],
        },
        sources: [],
      };
    }

    try {
      const submissionsUrl = `https://data.sec.gov/submissions/CIK${cik}.json`;
      const subRes = await fetch(submissionsUrl, {
        headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!subRes.ok) {
        throw new Error(`SEC submissions returned ${subRes.status}`);
      }
      const sub = (await subRes.json()) as SecForm4Index;
      const recent = sub.filings?.recent;
      if (!recent?.form) {
        return {
          summary: `$${T} insider activity — no recent filings index.`,
          data: {
            ticker: T,
            windowDays: days,
            netDirection: "FLAT" as const,
            netValue: 0,
            totalTxns: 0,
            topInsiders: [],
            recentTxns: [],
            items: [{ kind: "ticker" as const, ticker: T, tag: "no filings", text: "No recent filings on EDGAR." }],
          },
          sources: [
            { provider: "SEC EDGAR", title: `${T} Insider Activity`, url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${T}&type=4` },
          ],
        };
      }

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

      const items: Array<
        | { kind: "generic"; text: string }
        | { kind: "ticker"; ticker: string; tag: string; text: string }
      > = [];
      const valueStr =
        Math.abs(netValue) >= 1e6
          ? `$${(Math.abs(netValue) / 1e6).toFixed(1)}M`
          : `$${Math.round(Math.abs(netValue) / 1e3)}K`;
      items.push({
        kind: "ticker",
        ticker: T,
        tag: netDirection,
        text:
          totalTxns === 0
            ? `No Form 4 transactions in the last ${days} days.`
            : `Net ${valueStr} ${netValue >= 0 ? "buying" : "selling"} across ${totalTxns} transaction(s) by ${byInsider.size} insider(s).`,
      });
      for (const ins of topInsiders) {
        const v = ins.netValue;
        const vStr =
          Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1e3)}K`;
        items.push({
          kind: "generic",
          text: `${ins.name} (${ins.role}) — ${ins.netShares >= 0 ? "+" : ""}${ins.netShares.toLocaleString()} shares · ${vStr} · ${ins.txnCount} txn`,
        });
      }
      if (recentTxns.length > topInsiders.length * 2) {
        items.push({
          kind: "generic",
          text: `… ${recentTxns.length} total transactions parsed.`,
        });
      }

      return {
        summary: `$${T} insider — ${netDirection}${totalTxns > 0 ? ` (${valueStr} net, ${totalTxns} txn)` : ""}.`,
        data: {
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
          items,
        },
        sources: [
          {
            provider: "SEC EDGAR",
            title: `${T} Form 4 Insider Transactions`,
            url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${T}&type=4`,
          },
        ],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "SEC error";
      return {
        summary: `$${T} insider activity — fetch failed: ${msg}.`,
        data: {
          ticker: T,
          windowDays: days,
          netDirection: "FLAT" as const,
          netValue: 0,
          totalTxns: 0,
          topInsiders: [],
          recentTxns: [],
          items: [{ kind: "ticker" as const, ticker: T, tag: "error", text: msg }],
        },
        sources: [
          { provider: "SEC EDGAR", title: `${T} Form 4 Insider Transactions`, url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${T}&type=4` },
        ],
      };
    }
  },
});
