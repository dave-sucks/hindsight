/**
 * get-sec-filings.find.test.ts — one call for a figure in several stocks'
 * newest filings (docs/plans/TOOLS.md §3: the FDA dates agent made 10 calls,
 * a search and a read a stock, for five cash lines). `find` reads each
 * stock's newest filing of the form, whole, and returns the lines that hold
 * the phrase, with no link to pass back.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { secFilingsOver, linesWith, FIND_LINES, type SecFilingsSource } from "./get-sec-filings";
import type { ToolContext } from "@/lib/agent/tool-context";

const NOW = new Date("2026-12-10T15:00:00Z");
const filing = (ticker: string, form: string, filedDate: string) => ({
  accession: `0000-${ticker}-${filedDate}`, cik: "1", ticker, form, rootForm: form, items: [], filedDate, tier: "ROUTINE",
  url: `https://www.sec.gov/Archives/edgar/data/1/${ticker}-${filedDate}.htm`, companyName: ticker, exchange: null, filers: [],
});
const TEXTS: Record<string, string> = {
  "MRNA-2026-11-06": "Cover page\nCash and cash equivalents $1,927 million at September 30, 2026\nOther text\nRestricted cash and cash equivalents $12 million",
  "VRTX-2026-11-03": "Liquidity\nWe have no line about it.",
};

function source(): { src: SecFilingsSource; reads: Array<{ ref: string; whole?: boolean }>; searches: unknown[] } {
  const reads: Array<{ ref: string; whole?: boolean }> = [];
  const searches: unknown[] = [];
  const src: SecFilingsSource = {
    now: () => NOW,
    search: async (q) => {
      searches.push(q);
      return {
        filings: [filing("MRNA", "10-Q", "2026-11-06"), filing("MRNA", "10-Q", "2026-08-01"), filing("VRTX", "10-Q", "2026-11-03")] as never,
        matched: 3, truncated: false, unknownTickers: ["ZZZZ"],
      } as never;
    },
    read: async (q) => {
      reads.push({ ref: q.ref, whole: q.whole });
      const key = q.ref.split("/").pop()!.replace(".htm", "");
      return {
        ok: true,
        filing: { company: key, form: "10-Q", filedDate: key.slice(-10), accession: key, items: [], url: q.ref },
        document: { type: "10-Q", name: key, url: q.ref, isPressRelease: false },
        text: TEXTS[key], sections: [], trimmed: false, shown: TEXTS[key].length, total: TEXTS[key].length, cut: false, others: [],
      };
    },
  };
  return { src, reads, searches };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = async (src: SecFilingsSource, args: Record<string, unknown>): Promise<any> =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (secFilingsOver(src)({ runId: "r", userId: "u", accountId: "a", groupId: (p: string) => p } as unknown as ToolContext) as any).execute(args);

describe("find: a phrase in each stock's newest filing of a form, one call", () => {
  it("reads only the newest 10-Q of each stock, whole, and gives the lines with the phrase", async () => {
    const { src, reads, searches } = source();
    const out = await run(src, { symbols: ["MRNA", "vrtx", "ZZZZ"], forms: ["10-Q"], find: "cash and cash equivalents" });
    expect(searches).toHaveLength(1);
    expect(reads.map((r) => r.ref.split("/").pop())).toEqual(["MRNA-2026-11-06.htm", "VRTX-2026-11-03.htm"]);
    expect(reads.every((r) => r.whole)).toBe(true);
    const text: string = out.data.text;
    expect(text).toContain('MRNA 10-Q filed 2026-11-06, 2 lines with "cash and cash equivalents":');
    expect(text).toContain("  Cash and cash equivalents $1,927 million at September 30, 2026");
    expect(text).toContain('VRTX 10-Q filed 2026-11-03: no line with "cash and cash equivalents"');
    expect(text).toContain("ZZZZ: not on SEC's company list.");
    // The model reads the text: no links in it.
    expect(text).not.toContain("https://");
    expect(out.sources.map((s: { url: string }) => s.url)).toContain("https://www.sec.gov/Archives/edgar/data/1/MRNA-2026-11-06.htm");
  });

  it("asks for the form beside the phrase instead of guessing one", async () => {
    const out = await run(source().src, { symbols: ["MRNA"], find: "cash" });
    expect(out.summary).toContain("find needs the stocks (symbols) and the form to read");
  });

  it("a table whose cells come one a line reads as one row: the label, then its figures (CGEM's 10-Q, Nov 10)", () => {
    const text = ["Current assets:", "Cash and cash equivalents", "$", "88,260", "$", "88,332", "Short-term investments", "201,313"].join("\n");
    expect(linesWith(text, "cash and cash equivalents").lines).toEqual(["Cash and cash equivalents $ 88,260 $ 88,332"]);
  });

  it("a long line is cut around the phrase, and the first few lines come with how many there were", () => {
    const long = `${"x".repeat(1000)} the PDUFA date is December 27 ${"y".repeat(1000)}`;
    const { lines, total } = linesWith([long, ...Array.from({ length: 10 }, (_, i) => `PDUFA line ${i}`)].join("\n"), "pdufa date");
    expect(total).toBe(1);
    expect(lines[0]).toContain("the PDUFA date is December 27");
    expect(lines[0].length).toBeLessThan(330);
    expect(linesWith(Array.from({ length: 10 }, (_, i) => `PDUFA line ${i}`).join("\n"), "pdufa").lines).toHaveLength(FIND_LINES);
  });
});
