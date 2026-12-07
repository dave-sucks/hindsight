/**
 * The insider loader on CrowdStrike's real filings (__fixtures__/crwd-form4-2026-12-07.json): one
 * director's Jun 22 Form 4, which reported a grant of RSUs as an open-market sale (code S), the Oct 19
 * amendment (4/A) that corrects it to a grant, and the Oct 19 sales under a 10b5-1 plan adopted Jul 6.
 * Before: the amendment was read as more trades on top of the original, so the wrong sale stayed counted
 * (gap g-insider-amended-form4), and the planned sales read like ones she chose that day
 * (gap g-insider-planned-sale).
 */
import fixture from "@/lib/agent/__fixtures__/crwd-form4-2026-12-07.json";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/market-data/sec-filings", () => ({
  ...jest.requireActual("@/lib/market-data/sec-filings"),
  secUserAgent: () => "test",
  loadCompanyList: async () => ({ byTicker: new Map([["CRWD", { cik: fixture.cik }]]) }),
}));

import { form4Header, form4Transactions, loadInsiderActivity, withAmendments } from "./insider-activity";

const xml = fixture.xml as Record<string, string>;
const [sold, amendment, original] = fixture.recent.accessionNumber.map((a) => xml[a]);

beforeAll(() => {
  jest.useFakeTimers({ now: new Date("2026-10-20T18:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  global.fetch = jest.fn(async (url: string) => {
    const u = String(url);
    const text = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, text: async () => body, json: async () => JSON.parse(body) });
    if (u.includes("/submissions/")) return text(JSON.stringify({ filings: { recent: fixture.recent } }));
    const acc = Object.keys(xml).find((a) => u.includes(`/${a.replace(/-/g, "")}/`));
    return acc ? text(xml[acc]) : text("", false);
  }) as never;
});
afterAll(() => jest.useRealTimers());

describe("an amended Form 4 replaces the filing it corrects", () => {
  it("reads what each filing says of itself", () => {
    expect(form4Header(amendment)).toEqual({ ownerCik: "0001872303", amends: "2026-06-22", restatesTrades: true });
    expect(form4Header(original)).toEqual({ ownerCik: "0001872303", amends: null, restatesTrades: true });
  });

  it("the original alone reads a 402-share sale on Jun 17; with its amendment, nothing", () => {
    expect(form4Transactions(original)).toMatchObject([{ date: "2026-06-17", side: "SELL", shares: 402 }]);
    const filings = [
      { form: "4/A", filed: "2026-10-19", xml: amendment },
      { form: "4", filed: "2026-06-22", xml: original },
    ];
    expect(withAmendments(filings)).toEqual([[], []]);
  });

  it("an amendment with no trades in it (a footnote fixed) leaves the original counted", () => {
    const footnoteOnly = amendment.replace(/<nonDerivativeTable>[\s\S]*<\/nonDerivativeTable>/, "<nonDerivativeTable></nonDerivativeTable>");
    expect(withAmendments([{ form: "4/A", filed: "2026-10-19", xml: footnoteOnly }, { form: "4", filed: "2026-06-22", xml: original }])[1]).toHaveLength(1);
  });

  it("the loader over 150 days: the Oct 19 sales only, no sale in June", async () => {
    const out = await loadInsiderActivity("CRWD", 150);
    expect(out!.recentTxns.every((t) => t.date >= "2026-10-01" && t.side === "SELL")).toBe(true);
    expect(out!.recentTxns.some((t) => t.date === "2026-06-17")).toBe(false);
  });
});

describe("a sale under a 10b5-1 plan says so", () => {
  it("each row its footnote ties to the plan is marked; the grant isn't a trade at all", () => {
    const rows = form4Transactions(sold);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.every((r) => r.side === "SELL" && r.planned === true)).toBe(true);
    expect(form4Transactions(original)[0].planned).toBeUndefined();
  });

  it("with the box ticked and no footnote naming the plan, every row is the plan's; with neither, none", () => {
    const noFootnote = sold.replace(/Includes shares sold pursuant to a 10b5-1 plan adopted on [^<]+/, "Includes shares to be issued.");
    expect(form4Transactions(noFootnote).every((r) => r.planned)).toBe(true);
    const noBox = noFootnote.replace(/<aff10b5One>\s*1\s*<\/aff10b5One>/, "<aff10b5One>0</aff10b5One>");
    expect(form4Transactions(noBox).some((r) => r.planned)).toBe(false);
  });

});
