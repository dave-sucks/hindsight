/**
 * form4.ts — who filed a Form 4, and as what (gap g-insider-count).
 *
 * Finnhub's insider rows name a filer and nothing else: a CEO, a director and a
 * 10% owner read the same. The Form 4 itself says each reporting owner's
 * relationship to the company (officer and title, director, 10% owner). Every
 * Finnhub row carries its filing's accession number (`id`), so a buy's role is
 * read off its own filing on SEC EDGAR (free, no key). The insider loader
 * (lib/agent/thesis-research/data/insider-activity.ts) reads the same XML.
 */
import { loadCompanyList, loadRecentFilings, secUserAgent } from "@/lib/market-data/sec-filings";

/** One reporting owner of a Form 4: the name as filed, and the relationship in words. */
export interface Form4Owner {
  name: string;
  /** "Chief Financial Officer", "Director", "10% Owner", "Chief Executive Officer and Director". */
  role: string;
}

/**
 * The raw Form 4 XML. The submissions index names each filing's primary
 * document under the folder SEC renders it from (`xslF345X06/…xml`); the
 * filing's own XML is the same name at the accession's root. Pure.
 */
export function form4XmlUrl(cik: string, accession: string, primaryDocument: string): string {
  const doc = primaryDocument.split("/").pop() ?? primaryDocument;
  return `https://www.sec.gov/Archives/edgar/data/${parseInt(cik, 10)}/${accession.replace(/-/g, "")}/${doc}`;
}

const flag = (block: string, tag: string) => new RegExp(`<${tag}>\\s*(1|true)\\s*</${tag}>`).test(block);
const text = (block: string, tag: string) => block.match(new RegExp(`<${tag}>([^<]+)</${tag}>`))?.[1]?.replace(/\s+/g, " ").trim() || null;

/** A reporting owner's relationship in words: the officer's title, then Director, then 10% Owner, joined; "Insider" with none. Pure. */
export function ownerRole(relationship: string): string {
  const parts = [
    flag(relationship, "isOfficer") || text(relationship, "officerTitle") ? (text(relationship, "officerTitle") ?? "Officer") : null,
    flag(relationship, "isDirector") ? "Director" : null,
    flag(relationship, "isTenPercentOwner") ? "10% Owner" : null,
  ].filter((p): p is string => p != null);
  if (parts.length) return parts.join(" and ");
  return (flag(relationship, "isOther") ? text(relationship, "otherText") : null) ?? "Insider";
}

/** Every reporting owner on a Form 4, in filing order: a fund filing as three entities lists three. Pure. */
export function form4Owners(xml: string): Form4Owner[] {
  return (xml.match(/<reportingOwner>[\s\S]*?<\/reportingOwner>/g) ?? []).flatMap((block) => {
    const name = text(block, "rptOwnerName");
    const relationship = block.match(/<reportingOwnerRelationship>([\s\S]*?)<\/reportingOwnerRelationship>/)?.[1] ?? "";
    return name ? [{ name, role: ownerRole(relationship) }] : [];
  });
}

/** Names as Finnhub and EDGAR write them can differ in case and spacing. */
export const sameName = (a: string, b: string) => a.replace(/[^a-z0-9]/gi, "").toLowerCase() === b.replace(/[^a-z0-9]/gi, "").toLowerCase();

/** The most filings read for one stock's roles: a cluster is a handful. */
const MAX_FILINGS = 20;
/** The most filings read from EDGAR at once (SEC's limit is 10 requests a second per client). */
export const MAX_IN_FLIGHT = 5;

/**
 * The reporting owners of each named filing (by accession number), read from
 * EDGAR. A filing EDGAR doesn't list or won't serve is left out; null when the
 * company or its filings index can't be read. Fail-open for every caller.
 */
export async function loadForm4Owners(ticker: string, accessions: string[]): Promise<Map<string, Form4Owner[]> | null> {
  const wanted = [...new Set(accessions.filter(Boolean))].slice(0, MAX_FILINGS);
  if (!wanted.length) return new Map();
  try {
    const cik = (await loadCompanyList())?.byTicker.get(ticker.toUpperCase())?.cik;
    if (!cik) return null;
    const recent = await loadRecentFilings(cik);
    const docs = new Map<string, string>();
    (recent.accessionNumber ?? []).forEach((a, i) => {
      const doc = recent.primaryDocument?.[i];
      if (a && doc) docs.set(a, doc);
    });
    const out = new Map<string, Form4Owner[]>();
    const queue = wanted.filter((acc) => docs.has(acc));
    // A few at a time: SEC blocks a client for about 10 minutes above 10 requests a second, and the filing triggers share that access.
    const worker = async () => {
      for (let acc = queue.shift(); acc != null; acc = queue.shift()) {
        const res = await fetch(form4XmlUrl(cik, acc, docs.get(acc)!), {
          headers: { "User-Agent": secUserAgent(), Accept: "application/xml" },
          signal: AbortSignal.timeout(8_000),
        }).catch(() => null);
        const xml = res?.ok ? await res.text().catch(() => "") : "";
        const owners = xml.includes("<ownershipDocument") ? form4Owners(xml) : [];
        if (owners.length) out.set(acc, owners);
      }
    };
    await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, queue.length) }, worker));
    return out;
  } catch {
    return null;
  }
}
