/**
 * get_insider_activity on MP Materials' real filings as EDGAR served them on
 * 2026-12-01 (__fixtures__/mp-form4-2026-12-01.json): open-market purchases
 * Nov 10 to 17, shares withheld for tax Oct 13, a grant Sep 30. The tool used
 * to read each filing through `{accession}-index.json`, which EDGAR now
 * answers with an HTML page, so every filing read as empty and the Writer was
 * told "No Form 4 transactions in the last 90 days" (93 of 96 requests, Nov 17
 * to Dec 1). It also counted any acquired row as buying, a grant included.
 */
import fixture from "@/lib/agent/__fixtures__/mp-form4-2026-12-01.json";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/market-data/sec-filings", () => ({
  secUserAgent: () => "test",
  loadCompanyList: async () => ({ byTicker: new Map([["MP", { cik: fixture.cik }]]) }),
}));

import { createToolContext } from "@/lib/agent/tool-context";
import { form4Transactions, form4XmlUrl, getInsiderActivity } from "./get-insider-activity";

type Txn = { date: string; side: string; shares: number; avgPrice: number };
type Out = { data: { netDirection: string; totalTxns: number; recentTxns: Txn[] }; summary: string };

const xml = fixture.xml as Record<string, string>;
const run = (ticker: string) =>
  (getInsiderActivity(createToolContext({ runId: "t", userId: "u" } as never)) as unknown as { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean } & Out> }).execute(
    { ticker },
    { toolCallId: "t", messages: [] },
  );

/** EDGAR as it answered on Dec 1: the submissions index, each filing's XML, and HTML for the old index route. */
function serveEdgar() {
  global.fetch = jest.fn(async (url: string) => {
    const u = String(url);
    const text = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, text: async () => body, json: async () => JSON.parse(body) });
    if (u.includes("/submissions/")) return text(JSON.stringify({ filings: { recent: fixture.recent } }));
    if (u.endsWith("-index.json")) return text(fixture.indexJsonServed);
    const acc = Object.keys(xml).find((a) => u.includes(`/${a.replace(/-/g, "")}/`));
    return acc ? text(xml[acc]) : text("", false);
  }) as never;
}

beforeAll(() => {
  jest.useFakeTimers({ now: new Date("2026-12-01T18:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
});
afterAll(() => jest.useRealTimers());

describe("get_insider_activity reads MP's Form 4s", () => {
  it("finds the filing's XML at the accession's root, not under SEC's rendering folder", () => {
    expect(form4XmlUrl(fixture.cik, "0001831686-26-000014", "xslF345X06/wk-form4_1794964129.xml")).toBe(
      `https://www.sec.gov/Archives/edgar/data/${parseInt(fixture.cik, 10)}/000183168626000014/wk-form4_1794964129.xml`,
    );
  });

  it("counts the open-market purchases and leaves the tax withholding and the grant out", async () => {
    serveEdgar();
    const out = await run("MP");
    expect(out.ok).toBe(true);
    const txns = out.data.recentTxns;
    // Eight purchase lines, Nov 10 to 17, 98,603 shares; the Oct 13 tax withholding and the Sep 30 grant are not among them.
    expect(txns).toHaveLength(8);
    expect(txns.every((t) => t.side === "BUY" && t.date >= "2026-11-10" && t.date <= "2026-11-17")).toBe(true);
    expect(txns.reduce((n, t) => n + t.shares, 0)).toBe(98603);
    expect(out.data.netDirection).toBe("BUYING");
  });

  it("reads a grant as nothing, and a purchase as a buy at its price", () => {
    const filings = Object.values(xml);
    const grant = filings.find((x) => /<transactionCode>A<\/transactionCode>/.test(x))!;
    const tax = filings.find((x) => /<transactionCode>F<\/transactionCode>/.test(x))!;
    const bought = filings.find((x) => /<transactionCode>P<\/transactionCode>/.test(x))!;
    expect(form4Transactions(grant)).toEqual([]);
    expect(form4Transactions(tax)).toEqual([]);
    const [p] = form4Transactions(bought);
    expect(p).toMatchObject({ side: "BUY" });
    expect(p.avgPrice).toBeGreaterThan(0);
  });

  it("says the read failed, never 'no transactions', when no filing can be read", async () => {
    const submissions = JSON.stringify({ filings: { recent: fixture.recent } });
    global.fetch = jest.fn(async (url: string) => {
      const body: string = String(url).includes("/submissions/") ? submissions : fixture.indexJsonServed;
      return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
    }) as never;
    const out = await run("MP");
    expect(out.summary).toMatch(/fetch failed: none of its \d+ Form 4 filings could be read/);
    expect(out.summary).not.toMatch(/No Form 4 transactions/);
  });
});
