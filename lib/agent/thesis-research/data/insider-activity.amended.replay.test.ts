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
    expect(form4Header(amendment)).toEqual({ ownerCik: "0001872303", amends: "2026-06-22" });
    expect(form4Header(original)).toEqual({ ownerCik: "0001872303", amends: null });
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

describe("an amendment replaces the rows it restates, not the whole filing", () => {
  const rowsOf = (x: string) => x.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? [];
  /** The Oct 19 filing cut to the rows wanted, moved to a date, or made a 4/A of the filing of a given day. */
  const form = (keep: number[], opts: { date?: string; amends?: string; owner?: string } = {}) => {
    const rows = rowsOf(sold);
    let out = sold.replace(/<nonDerivativeTable>[\s\S]*<\/nonDerivativeTable>/, `<nonDerivativeTable>${keep.map((i) => rows[i]).join("")}</nonDerivativeTable>`);
    if (opts.date) out = out.replace(/(<transactionDate>\s*<value>)[^<]+/g, `$1${opts.date}`);
    if (opts.amends) out = out.replace(/<documentType>[^<]+<\/documentType>/, `<documentType>4/A</documentType><dateOfOriginalSubmission>${opts.amends}</dateOfOriginalSubmission>`);
    if (opts.owner) out = out.replace(/<rptOwnerCik>[^<]+/, `<rptOwnerCik>${opts.owner}`);
    return out;
  };
  const shares = (lists: ReturnType<typeof withAmendments>) => lists.map((l) => l.reduce((s, t) => s + t.shares, 0));
  const all = (keep: number[]) => form4Transactions(form(keep)).reduce((s, t) => s + t.shares, 0);

  it("a 4/A that restates one of three sales drops that one and keeps the other two", () => {
    const out = withAmendments([{ form: "4/A", filed: "2026-10-21", xml: form([0], { amends: "2026-10-19" }) }, { form: "4", filed: "2026-10-19", xml: form([0, 1, 2]) }]);
    expect(out[1]).toHaveLength(2);
    expect(shares(out)).toEqual([all([0]), all([1, 2])]);
  });

  it("two Form 4s the same day: only the rows the 4/A restates go, the other filing stays whole", () => {
    const morning = form([0, 1], { date: "2026-10-15" });
    const evening = form([2, 3], { date: "2026-10-16" });
    const out = withAmendments([
      { form: "4/A", filed: "2026-10-21", xml: form([2, 3], { date: "2026-10-16", amends: "2026-10-19" }) },
      { form: "4", filed: "2026-10-19", xml: evening },
      { form: "4", filed: "2026-10-19", xml: morning },
    ]);
    expect(out.map((l) => l.length)).toEqual([2, 0, 2]);
  });

  it("a 4/A that adds a row the original left out keeps both", () => {
    const out = withAmendments([{ form: "4/A", filed: "2026-10-21", xml: form([5], { amends: "2026-10-19" }) }, { form: "4", filed: "2026-10-19", xml: form([0, 1, 2]) }]);
    expect(out.map((l) => l.length)).toEqual([1, 3]);
  });

  it("two amendments of one filing count its rows once", () => {
    const fix = form([2, 3], { amends: "2026-10-19" });
    const out = withAmendments([{ form: "4/A", filed: "2026-10-23", xml: fix }, { form: "4/A", filed: "2026-10-21", xml: fix }, { form: "4", filed: "2026-10-19", xml: form([2, 3]) }]);
    expect(out.map((l) => l.length)).toEqual([2, 0, 0]);
  });

  it("another owner's Form 4 the same day stays", () => {
    const out = withAmendments([
      { form: "4/A", filed: "2026-10-21", xml: form([2, 3], { amends: "2026-10-19" }) },
      { form: "4", filed: "2026-10-19", xml: form([2, 3]) },
      { form: "4", filed: "2026-10-19", xml: form([2, 3], { owner: "0009999999" }) },
    ]);
    expect(out.map((l) => l.length)).toEqual([2, 0, 2]);
  });

  /** One row of the Oct 19 filing made another code, shares and day. */
  const coded = (code: string, shares: number, date = "2026-10-15") =>
    rowsOf(sold)[0]!
      .replace(/<transactionCode>[^<]+</, `<transactionCode>${code}<`)
      .replace(/(<transactionShares>\s*<value>)[^<]+/, `$1${shares}`)
      .replace(/(<transactionDate>\s*<value>)[^<]+/, `$1${date}`);
  const withRows = (rows: string[], amends?: string) =>
    sold
      .replace(/<nonDerivativeTable>[\s\S]*<\/nonDerivativeTable>/, `<nonDerivativeTable>${rows.join("")}</nonDerivativeTable>`)
      .replace(/<documentType>[^<]+<\/documentType>/, amends ? `<documentType>4/A</documentType><dateOfOriginalSubmission>${amends}</dateOfOriginalSubmission>` : "$&");

  it("a 4/A that restates an exercise, or shares withheld for tax, keeps the sale beside it of the same size", () => {
    const exercise = withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("M", 10_000)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: withRows([coded("M", 10_000), coded("S", 10_000)]) }]);
    expect(exercise[1]).toMatchObject([{ side: "SELL", shares: 10_000 }]);
    const withheld = withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("F", 750)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: withRows([coded("F", 750), coded("S", 750)]) }]);
    expect(withheld[1]).toMatchObject([{ side: "SELL", shares: 750 }]);
  });

  it("a 4/A row of another code takes a row that is no trade before the sale of the same size", () => {
    const original = withRows([coded("M", 500), coded("S", 500), coded("F", 500)]);
    expect(withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("M", 500), coded("M", 500)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: original }])[1]).toHaveLength(1);
    expect(withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("A", 500)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: withRows([coded("S", 500), coded("F", 500)]) }])[1]).toHaveLength(1);
    expect(withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("A", 500), coded("A", 500)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: original }])[1]).toHaveLength(1);
  });

  it("a 4/A that refiles a sale under another code drops the sale (CrowdStrike's grant, made up the same way)", () => {
    const out = withAmendments([{ form: "4/A", filed: "2026-10-21", xml: withRows([coded("A", 402)], "2026-10-19") }, { form: "4", filed: "2026-10-19", xml: withRows([coded("S", 402), coded("A", 18, "2026-10-16")]) }]);
    expect(out).toEqual([[], []]);
  });

  it("a 4/A that couldn't be read, or names a day with no Form 4 of its owner, drops nothing", () => {
    expect(withAmendments([{ form: "4/A", filed: "2026-10-21", xml: null }, { form: "4", filed: "2026-10-19", xml: form([2, 3]) }])[1]).toHaveLength(2);
    expect(withAmendments([{ form: "4/A", filed: "2026-10-21", xml: form([2, 3], { amends: "2026-10-16" }) }, { form: "4", filed: "2026-10-19", xml: form([2, 3]) }]).map((l) => l.length)).toEqual([2, 2]);
  });
});

describe("a footnote that says the sale was not the plan's", () => {
  const PLAN_NOTE = /Includes shares sold pursuant to a 10b5-1 plan adopted on [^<]+/;
  const marks = (text: string, box = "1") =>
    form4Transactions(sold.replace(PLAN_NOTE, text).replace(/<aff10b5One>\s*1\s*<\/aff10b5One>/, `<aff10b5One>${box}</aff10b5One>`)).map((r) => !!r.planned);

  // Every denial read across #1325's five reads, each a sale the owner chose with the box ticked or not.
  it.each([
    "None of the shares were sold under a Rule 10b5-1 trading plan.",
    "The reporting person has no Rule 10b5-1 trading plan in effect.",
    "The sale was made outside of the reporting person's Rule 10b5-1 trading plan.",
    "The reporting person's Rule 10b5-1 trading plan expired on August 1, 2026; this sale was made in an open trading window.",
    "The sale was made other than pursuant to a Rule 10b5-1 trading plan.",
    "The reporting person terminated the Rule 10b5-1 trading plan on September 1, 2026.",
    "The sale was made without a trading plan.",
    "This was a discretionary sale by the reporting person.",
    "The reporting person adopted a Rule 10b5-1 trading plan on March 2, 2026. The sales reported on this form were not made pursuant to that plan.",
    "The reporting person has a Rule 10b5-1 trading plan. This sale was made outside of it.",
    "The reporting person's Rule 10b5-1 trading plan covers other shares. These shares were not sold under it.",
    "The sale followed the expiration of the reporting person's Rule 10b5-1 trading plan.",
    "The sale was made prior to the adoption of the reporting person's Rule 10b5-1 trading plan.",
    "The sale was made in an open-market transaction rather than under the reporting person's Rule 10b5-1 trading plan.",
    "The sale was unrelated to the reporting person's Rule 10b5-1 trading plan.",
    "The shares were not sold by Smith Capital Partners, L.P. pursuant to a Rule 10b5-1 trading plan.",
    "The sales reported were not made pursuant to a Rule 10b5-1 trading plan.",
    "The reporting person's Rule 10b5-1 trading plan was terminated on September 1, 2026.",
    "The reporting person's Rule 10b5-1 trading plan was terminated on September 1, 2026; these sales were discretionary.",
    // The fifth read: two that had read as planned with the box ticked, then the plan named loosely.
    "This was not a non-discretionary sale.",
    "The plan was not modified; this sale was not made under it.",
    "The sales were not made pursuant to the Plan.",
    "The sales were not made pursuant to a Rule 10b-5-1 plan.",
    "The sales were not made pursuant to a pre-arranged plan under Rule 10b5\u20111.",
    // Then the denials no word list had caught.
    "The sale was made before the adoption of the reporting person's Rule 10b5-1 trading plan.",
    "The sale was neither pre-arranged nor made pursuant to a Rule 10b5-1 trading plan.",
    "The reporting person has never adopted a Rule 10b5-1 trading plan.",
    "This sale wasn't made pursuant to a Rule 10b5-1 trading plan.",
    "The sale was made at the reporting person's discretion; the Rule 10b5-1 trading plan covers other shares.",
    "The sale was made separately from the reporting person's Rule 10b5-1 trading plan.",
    "The sale was made independently of the reporting person's Rule 10b5-1 trading plan.",
    "The reporting person's Rule 10b5-1 trading plan ended on August 1, 2026.",
    "The reporting person cancelled the Rule 10b5-1 trading plan on September 1, 2026.",
    "The reporting person revoked the Rule 10b5-1 trading plan on September 1, 2026.",
    "The sale was made after the Rule 10b5-1 trading plan was completed.",
    "This sale is excluded from the reporting person's Rule 10b5-1 trading plan.",
    "The reporting person's Rule 10b5-1 trading plan does not cover these shares.",
    "The reporting person's Rule 10b5-1 trading plan provides for non-discretionary sales. This sale is separate from it.",
    "A non-discretionary sale under the Rule 10b5-1 trading plan was cancelled; this sale was made in its place.",
    "The shares were not sold under the plan and this was a discretionary sale.",
    "This was not a non-discretionary sale under the reporting person's Rule 10b5-1 trading plan.",
    "No. 2 of the reporting person's sales was not made pursuant to a 10b5-1 plan.",
    "The other sales on this form were non-discretionary sales under a Rule 10b5-1 trading plan. This one was a discretionary sale.",
    "The sale was not non-discretionary; the reporting person chose to sell outside the Rule 10b5-1 trading plan.",
  ])("'%s' is a sale the owner chose, box or no box", (text) => {
    expect(marks(text, "0").some(Boolean)).toBe(false);
    expect(marks(text, "1").some(Boolean)).toBe(false);
  });

  it.each([
    "Includes shares sold pursuant to a 10b5-1 plan adopted on July 6, 2026.",
    "The sale was effected pursuant to a Rule 10b5-1 trading plan adopted by the reporting person on March 2, 2026.",
    "Sold pursuant to a Rule 10b5-1 trading plan and was non-discretionary.",
    "Sold pursuant to a Rule 10b5-1 trading plan adopted on March 2, 2026. The price is a weighted average; the reporting person undertakes to provide full information on request.",
    "Sold in accordance with a trading plan intended to satisfy Rule 10b5\u20111(c).",
  ])("'%s' is the plan's, box or no box", (text) => {
    expect(marks(text, "0").every(Boolean)).toBe(true);
    expect(marks(text, "1").every(Boolean)).toBe(true);
  });

  it.each([
    "Sold pursuant to a Rule 10b5-1 trading plan that was not modified after its adoption on May 1, 2026.",
    "Sold under the reporting person's Rule 10b5-1 trading plan No. 2, adopted on May 1, 2026.",
    "Shares sold to cover taxes under a Rule 10b5-1 instruction; the sale does not represent a discretionary trade by the reporting person.",
    "The sale was made under a trading plan that is intended to satisfy Rule 10b5-1(c); the reporting person did not exercise any discretion over the trade.",
    "Sold pursuant to a Rule 10b5-1 trading plan adopted on March 2, 2026. The reporting person disclaims beneficial ownership except to the extent of her pecuniary interest, and this report shall not be deemed an admission of ownership.",
  ])("a known miss on the safe side: '%s' reads as chosen", (text) => {
    expect(marks(text, "0").some(Boolean)).toBe(false);
  });

  // Fable's sixth read: a denial that names the plan as "adopted under Rule 10b5-1", negated by a word now on the list.
  it.each([
    "These shares were excluded from the trading plan the reporting person adopted under Rule 10b5-1.",
    "This sale was made apart from the plan the reporting person adopted under Rule 10b5-1.",
    "The reporting person's plan adopted under Rule 10b5-1 had lapsed at the time of this sale.",
    "The reporting person's plan adopted under Rule 10b5-1 was withdrawn on September 1, 2026.",
    "The reporting person's plan adopted pursuant to Rule 10b5-1 was suspended at the time of this sale.",
    "The reporting person's plan adopted pursuant to Rule 10b5-1 had been completed at the time of this sale.",
    "This sale exceeded the shares covered under the reporting person's Rule 10b5-1 trading plan.",
    "This sale was made after the term of the plan adopted under Rule 10b5-1.",
  ])("'%s' is a sale the owner chose, with the box ticked", (text) => {
    expect(marks(text, "1").some(Boolean)).toBe(false);
  });

  it("a company-plan note with a negation on a planned sale's row reads it as chosen, a known miss on the safe side", () => {
    const withNote = sold
      .replace("</footnotes>", '<footnote id="F99">Represents RSUs granted under the Company\'s 2020 Plan that have not yet vested.</footnote></footnotes>')
      .replace(/(<nonDerivativeTransaction>[\s\S]*?)(<footnoteId id="F1"\/>)/, '$1$2<footnoteId id="F99"/>');
    const rows = form4Transactions(withNote);
    expect(rows[0].planned).toBeUndefined();
    expect(rows.slice(1).every((r) => r.planned)).toBe(true);
  });

  it("'a pre-arranged plan' with no rule named is left to the box, a known miss on the safe side", () => {
    const text = "Sold pursuant to a pre-arranged plan adopted on March 2, 2026.";
    expect(marks(text, "0").some(Boolean)).toBe(false);
    expect(marks(text, "1").every(Boolean)).toBe(true);
  });

  it.each([
    "All sales on this form except this one were made under a Rule 10b5-1 trading plan.",
    "This transaction was a voluntary open-market sale, in addition to sales under the reporting person's Rule 10b5-1 trading plan.",
  ])("a known miss the other way, a negating word off the list ('except', 'in addition to'): '%s' reads as the plan's", (text) => {
    expect(marks(text, "0").every(Boolean)).toBe(true);
  });

  // Fable's plan wordings: each the plan's, box or no box.
  it.each([
    "Includes shares sold pursuant to a 10b5-1 plan adopted on July 6, 2026.",
    "The sale was effected pursuant to a Rule 10b5-1 trading plan adopted by the reporting person on March 2, 2026.",
    "Sold pursuant to a Rule 10b5-1 trading plan and was non-discretionary.",
    "Sold under a pre-arranged trading plan adopted March 2, 2026.",
    "Sold in accordance with a Rule 10b5-1 trading plan adopted March 2, 2026.",
    "Sold pursuant to a Rule 10b5-1 trading plan adopted on March 2, 2026. The reporting person disclaims beneficial ownership except to the extent of her pecuniary interest.",
    "Sold pursuant to a Rule 10b5-1 trading plan adopted on March 2, 2026. The price is a weighted average; the reporting person undertakes to provide full information on request.",
    "The shares were sold by Smith Capital Partners, L.P. pursuant to a Rule 10b5-1 trading plan.",
    "Sold pursuant to a written trading plan adopted by Jane Q. Doe on March 2, 2026.",
    "Sold pursuant to a trading plan adopted on Mar. 2, 2026 under Rule 10b5-1.",
    "Sold pursuant to a Rule 10b5-1 stock trading plan adopted on March 2, 2026.",
    "Bought pursuant to a Rule 10b5-1 purchase plan adopted on March 2, 2026.",
    "Sold pursuant to a Rule 10b5\u20111 trading plan adopted on March 2, 2026.",
    "Sold pursuant to a Rule 10b-5-1 plan adopted on March 2, 2026.",
    "Shares acquired under the Equity Incentive Plan were sold under a Rule 10b5-1 plan to cover taxes.",
  ])("'%s' is the plan's, box or no box", (text) => {
    expect(marks(text, "0").every(Boolean)).toBe(true);
    expect(marks(text, "1").every(Boolean)).toBe(true);
  });

  // Fable's ordinary boilerplate, each beside a plan sentence in one footnote, before it and after it.
  const PLAN_SAID = "The sales reported on this Form 4 were effected pursuant to a Rule 10b5-1 trading plan adopted by the reporting person on March 2, 2026.";
  it.each([
    ["weighted average, 'each separate price' (the SEC staff's wording)", "The price reported in Column 4 is a weighted average price. These shares were sold in multiple transactions at prices ranging from $498.00 to $502.50, inclusive. The reporting person undertakes to provide to the issuer, any security holder of the issuer, or the staff of the Securities and Exchange Commission, upon request, full information regarding the number of shares sold at each separate price within the range set forth in this footnote."],
    ["weighted average, 'each price' (no 'separate')", "The price reported is a weighted average price. The shares were sold in multiple transactions at prices ranging from $498.00 to $502.50. The reporting person undertakes to provide, upon request, full information regarding the number of shares sold at each price within the range."],
    ["CRWD's own price-range note", "This transaction was executed in multiple trades at prices ranging from $225.17 to $226.16. The price reported above reflects the weighted average sale price. The reporting person hereby undertakes to provide upon request to the SEC staff, the issuer or a security holder of the issuer full information regarding the number of shares and prices at which the transaction was effected."],
    ["upon request, complete information", "The price reported is a weighted average price. The reporting person will provide, upon request, complete information regarding the number of shares sold at each price."],
    ["the price exceeded the plan's limit", "The sales were made when the market price of the common stock exceeded the limit price set in the plan."],
    ["prices not exceeding / in excess of", "The shares were sold at prices in excess of $200.00 per share, as the plan provides."],
    ["disclaims beneficial ownership except to the extent of", "The reporting person disclaims beneficial ownership of these shares except to the extent of his pecuniary interest therein."],
    ["to cover taxes on the lapse of restrictions", "The sales were made to cover tax withholding obligations arising upon the lapse of restrictions on restricted stock."],
    ["upon completion of vesting", "The sales were made to satisfy tax obligations upon completion of the vesting of restricted stock units."],
    ["after completion of the cooling-off period", "The plan was adopted during an open trading window, and the sales began following completion of the applicable cooling-off period."],
    ["this sale completes the plan", "This transaction completes the sales contemplated by the plan."],
    ["the plan's term (adopted, runs until)", "The plan was adopted on March 2, 2026 and provides for sales until March 1, 2027."],
    ["excluding commissions", "The price reported excludes brokerage commissions and fees."],
    ["held by a trust; a suspended or withdrawn word is not in it", "The shares are held by the Smith Family Trust, of which the reporting person is trustee."],
    ["sell-to-cover is mandatory, issuer policy", "The sale was required by the issuer's equity incentive plan to cover tax withholding and was made automatically."],
  ])("a plan footnote with boilerplate (%s) is still the plan's", (_name, boilerplate) => {
    expect(marks(`${PLAN_SAID} ${boilerplate}`, "0").every(Boolean)).toBe(true);
    expect(marks(`${boilerplate} ${PLAN_SAID}`, "0").every(Boolean)).toBe(true);
  });

  it.each([
    ["disclaimer with 'shall not be deemed an admission' (already listed)", "The reporting person disclaims beneficial ownership of these shares except to the extent of his pecuniary interest therein, and this report shall not be deemed an admission that he is the beneficial owner of the shares."],
    ["option exercise the same day", "The shares sold were acquired the same day upon the exercise of stock options that were scheduled to expire on June 1, 2027."],
  ])("a known miss on the safe side: a plan footnote with boilerplate (%s) reads as chosen", (_name, boilerplate) => {
    expect(marks(`${PLAN_SAID} ${boilerplate}`, "1").some(Boolean)).toBe(false);
    expect(marks(`${boilerplate} ${PLAN_SAID}`, "1").some(Boolean)).toBe(false);
  });

  // A company's own plan, named with no negation, is no trading plan: the box decides.
  it.each([
    "The price is a weighted average; the shares were sold in multiple trades at prices from $498.00 to $502.50.",
    "The shares sold were acquired under the 2019 Equity Incentive Plan.",
    "Shares acquired under the Employee Stock Purchase Plan.",
    "The shares sold were issued on the vesting of RSUs granted under the Company's 2020 Plan.",
    "The shares sold were acquired under the Plan.",
    "The shares sold were granted under the 2021 Inducement Plan.",
    "The shares sold vested under the Company's Long-Term Performance Plan.",
    "The shares sold were issued pursuant to the Company's LTIP, a plan approved by shareholders.",
    "The shares sold were received pursuant to the Agreement and Plan of Merger.",
    "The shares sold were granted under the Directors' Plan.",
    "The shares sold vested in accordance with the terms of the 2020 Plan.",
    "The shares were sold under the issuer's sell-to-cover plan.",
  ])("'%s' leaves it to the box", (text) => {
    expect(marks(text, "0").some(Boolean)).toBe(false);
    expect(marks(text, "1").every(Boolean)).toBe(true);
  });

  it.each([
    "These sales were not made under the reporting person's stock sale plan.",
    "These sales were not made under the reporting person's stock selling plan.",
    "These sales were not made under the reporting person's share sales plan.",
    "These sales were not made under the reporting person's stock 10b5-1 plan.",
    "The shares were acquired under the Employee Stock Purchase Plan and were not sold under a trading plan.",
  ])("a plan of any name with a negation, '%s', is a sale the owner chose, box or no box", (text) => {
    expect(marks(text, "0").some(Boolean)).toBe(false);
    expect(marks(text, "1").some(Boolean)).toBe(false);
  });

  it("shares from a company plan sold under a trading plan are the plan's", () => {
    expect(marks("The shares were acquired under the 2019 Equity Incentive Plan and sold pursuant to a Rule 10b5-1 trading plan adopted on March 2, 2026.", "0").every(Boolean)).toBe(true);
  });

  it("a company-plan note on one row leaves the true plan rows planned, box or no box", () => {
    const withCompanyNote = (xml: string) =>
      xml
        .replace("</footnotes>", '<footnote id="F99">The shares sold were acquired under the Company\'s 2020 Plan.</footnote></footnotes>')
        .replace(/(<nonDerivativeTransaction>[\s\S]*?)(<footnoteId id="F1"\/>)/, '$1$2<footnoteId id="F99"/>');
    expect(form4Transactions(withCompanyNote(sold)).every((r) => r.planned)).toBe(true);
    const ticked = withCompanyNote(sold.replace(PLAN_NOTE, "Includes shares to be issued."));
    expect(form4Transactions(ticked).every((r) => r.planned)).toBe(true);
  });

  it("on a row that cites a plan footnote and one that says it was chosen, the chosen one wins", () => {
    const both = sold
      .replace("</footnotes>", '<footnote id="F99">This sale was not made under the plan.</footnote></footnotes>')
      .replace(/(<nonDerivativeTransaction>[\s\S]*?)(<footnoteId id="F1"\/>)/, '$1$2<footnoteId id="F99"/>');
    const rows = form4Transactions(both);
    expect(rows[0].planned).toBeUndefined();
    expect(rows.slice(1).every((r) => r.planned)).toBe(true);
  });

  it("a pre-arranged trading plan with no rule named is still a plan", () => {
    expect(marks("Sold under a pre-arranged trading plan adopted March 2, 2026.", "0").every(Boolean)).toBe(true);
  });
});
