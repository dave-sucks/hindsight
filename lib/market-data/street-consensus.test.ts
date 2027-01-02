/** Wall Street's targets, ratings and EPS estimates, read from the vendors' real replies (recorded 2026-12-21). */
import { alphaVantageEstimates, currentEstimate, estimateText, hasEstimates, latestPullBefore, readEstimates, readRatings, readTargets, sentisenseTargets, streetLine } from "@/lib/market-data/street-consensus";
import { rowForModel } from "@/lib/agent/row-for-model";

const reply = {
  isPreview: true,
  data: { ticker: "SMMT", currentPrice: 23.44, targetLow: 8.1546, targetMean: 31.0897, targetMedian: null, targetHigh: 64.347, numberOfAnalysts: 13, buy: 0, hold: 0, sell: 0, updatedAt: "2026-12-21T14:18:00Z" },
};

describe("SentiSense's targets", () => {
  it("reads the range, how many analysts set it and the New York day it was refreshed", () => {
    expect(readTargets(reply)).toEqual({ asOf: "2026-12-21", targetLow: 8.1546, targetAvg: 31.0897, targetHigh: 64.347, analysts: 13 });
    expect(readTargets({ data: { ...reply.data, updatedAt: "2026-12-22T01:10:00Z" } }).asOf).toBe("2026-12-21");
  });

  it("raises on a missing target or day, so nothing is stored", () => {
    expect(() => readTargets({ data: { ...reply.data, targetMean: null } })).toThrow("no targetMean");
    expect(() => readTargets({ data: { ...reply.data, updatedAt: undefined } })).toThrow("no updatedAt");
    expect(() => readTargets({ error: "entity_not_found" })).toThrow("sentisense consensus");
  });

  it("raises with no key, and makes no call", async () => {
    const fetch = jest.spyOn(global, "fetch");
    const key = process.env.SENTISENSE_API_KEY;
    delete process.env.SENTISENSE_API_KEY;
    await expect(sentisenseTargets("SMMT")).rejects.toThrow("SENTISENSE_API_KEY is not set");
    expect(fetch).not.toHaveBeenCalled();
    if (key) process.env.SENTISENSE_API_KEY = key;
    fetch.mockRestore();
  });
});

describe("Finnhub's ratings", () => {
  it("sums the newest month, whatever the order, and is null when nobody rated it", () => {
    const months = [
      { period: "2026-11-01", strongBuy: 6, buy: 11, hold: 7, sell: 0, strongSell: 0 },
      { period: "2026-12-01", strongBuy: 6, buy: 11, hold: 6, sell: 0, strongSell: 1 },
    ];
    expect(readRatings(months)).toEqual({ buy: 17, hold: 6, sell: 1, period: "2026-12-01" });
    expect(readRatings([{ period: "2026-12-01", strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0 }])).toBeNull();
    expect(readRatings([])).toBeNull();
    expect(readRatings(null)).toBeNull();
  });
});

/** Jabil's rows five days after its Dec 16 report. */
const JBL = [
  ["2028-08-31", "fiscal year", "27.4928", "22.1681"],
  ["2027-08-31", "fiscal year", "22.0871", "17.6918"],
  ["2027-05-31", "fiscal quarter", "5.6907", "4.5556"],
  ["2027-02-28", "fiscal quarter", "4.9659", "3.8295"],
  ["2026-11-30", "fiscal quarter", "4.0540", "4.0540"],
].map(([date, horizon, now, ago]) => ({ date, horizon, eps_estimate_average: now, eps_estimate_average_30_days_ago: ago }));
const jabil = { ticker: "JBL", asOf: "2026-12-21", currency: "USD", ...readEstimates(JBL, "2027-03-16", "2026-12-16") };

describe("Alpha Vantage's EPS estimates", () => {
  it("reads the quarter the next report covers and the fiscal year it is in, now and 30 days ago", () => {
    const read = { quarterEnd: "2027-02-28", quarterEps: 4.9659, quarterEpsMonthAgo: 3.8295, yearEnd: "2027-08-31", yearEps: 22.0871, yearEpsMonthAgo: 17.6918 };
    expect(jabil).toMatchObject(read);
    // No report scheduled: the first quarter to end after the last one.
    expect(readEstimates(JBL, null, "2026-12-16")).toEqual(read);
    // Before the Dec 16 report it was the quarter to November.
    expect(readEstimates(JBL, "2026-12-16", "2026-09-30").quarterEnd).toBe("2026-11-30");
  });

  it("picks the right quarter for the fastest and the slowest reporters", () => {
    const quarters = (...dates: string[]) => dates.map((date) => ({ date, horizon: "fiscal quarter", eps_estimate_average: "1", eps_estimate_average_30_days_ago: "1" }));
    // Oracle reports 8 days after its quarter ends, 98 after the one before.
    expect(readEstimates(quarters("2026-11-30", "2027-02-28", "2027-05-31"), "2027-03-08", "2026-12-14").quarterEnd).toBe("2027-02-28");
    // Costco reports the quarter dated May 31 on May 27, and is then on to August's.
    const costco = quarters("2027-02-28", "2027-05-31", "2027-08-31");
    expect(readEstimates(costco, "2027-05-27", "2027-03-04").quarterEnd).toBe("2027-05-31");
    expect(readEstimates(costco, "2027-09-23", "2027-05-27").quarterEnd).toBe("2027-08-31");
    // A small company reports its year in late March; with no last report on file, the quarter before the next one.
    expect(readEstimates(quarters("2026-12-31", "2027-03-31"), "2027-03-25", "2026-11-10").quarterEnd).toBe("2026-12-31");
    expect(readEstimates(quarters("2026-09-30", "2026-12-31", "2027-03-31"), "2027-02-02", null).quarterEnd).toBe("2026-12-31");
  });

  it("reads none where the source has none, and the words say so", () => {
    const none = readEstimates([], "2027-03-16", "2026-12-16");
    expect(none).toEqual({ quarterEnd: null, quarterEps: null, quarterEpsMonthAgo: null, yearEnd: null, yearEps: null, yearEpsMonthAgo: null });
    expect(estimateText({ ...jabil, ...none })).toBe("none on file");
    expect(streetLine({ street: null, epsEstimate: { ...jabil, ...none } })).toBeNull();
  });

  it("drops an estimate pulled before the last report: its quarter is the one reported", () => {
    expect(currentEstimate(jabil, "2026-12-16")).toBe(jabil);
    expect(currentEstimate(jabil, null)).toBe(jabil);
    expect(currentEstimate({ ...jabil, asOf: "2026-12-16" }, "2026-12-16")).toBeNull();
  });

  it("says each figure and how it moved, in the currency the company reports in", () => {
    expect(estimateText(jabil)).toBe(
      "quarter to Feb 2027 $4.97, from $3.83 30 days ago; year to Aug 2027 $22.09, from $17.69 30 days ago (as of 12-21; can trail a report by a week or more)",
    );
    const asml = { ...jabil, currency: "EUR", quarterEps: 15.3884, quarterEpsMonthAgo: 15.3884, yearEps: null };
    expect(estimateText(asml)).toContain("quarter to Feb 2027 EUR 15.39, unchanged in 30 days (as of");
    expect(estimateText({ ...jabil, quarterEps: -0.2216, quarterEpsMonthAgo: null, yearEps: -0.0037, yearEpsMonthAgo: -0.06 })).toContain("quarter to Feb 2027 -$0.22; year to Aug 2027 $0.00, from -$0.06 30 days ago");
    expect(estimateText(null)).toBe("none on file");
  });

  it("finds the latest pull stored before a moment, and none before the first", () => {
    const pull = (day: string, eps: string) => ({ pulledAt: new Date(`${day}T11:30:00Z`), payload: { estimates: [{ date: "2027-02-28", horizon: "fiscal quarter", eps_estimate_average: eps }] } as unknown });
    const pulls = [pull("2027-01-12", "4.10"), pull("2027-01-04", "3.90"), pull("2027-01-20", "4.97")];
    const found = latestPullBefore(pulls, new Date("2027-01-15T00:00:00Z"));
    expect(found).toBe(pulls[0]);
    const payload = found?.payload;
    expect(hasEstimates(payload) && payload.estimates[0].date).toBe("2027-02-28");
    // A pull stored at the moment itself is not before it.
    expect(latestPullBefore(pulls, pulls[1].pulledAt)).toBeNull();
    expect(latestPullBefore([], new Date())).toBeNull();
    expect([null, {}, { estimates: "none" }, { estimates: [{ date: 20270228 }] }].map(hasEstimates)).toEqual([false, false, false, false]);
  });

  it("never puts the key in an error: a refusal repeats it", async () => {
    const was = process.env.ALPHA_VANTAGE_API_KEY;
    process.env.ALPHA_VANTAGE_API_KEY = "SECRETKEY";
    const answer = jest.spyOn(global, "fetch");
    const ask = (body: unknown) => {
      answer.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
      return alphaVantageEstimates("SMMT").catch((err: Error) => err.message);
    };
    expect(await ask({ Information: "We have detected your API key as SECRETKEY and our limit is 25 requests per day." })).toBe("alphavantage refused: the key, 25 a day or 1 a second");
    expect(await ask({})).toEqual([]);
    expect(await ask({ symbol: "SMMT", estimates: [] })).toEqual([]);
    delete process.env.ALPHA_VANTAGE_API_KEY;
    answer.mockClear();
    await expect(alphaVantageEstimates("SMMT")).rejects.toThrow("ALPHA_VANTAGE_API_KEY is not set");
    expect(answer).not.toHaveBeenCalled();
    if (was) process.env.ALPHA_VANTAGE_API_KEY = was;
    answer.mockRestore();
  });
});

describe("the Street line", () => {
  const street = { ticker: "SMMT", ...readTargets(reply), buy: 17, hold: 6, sell: 1 };

  it("prints from a row with street set, and says when no EPS estimates are stored", () => {
    const out = rowForModel({ id: "t_smmt", ticker: "SMMT", status: "WATCHING", direction: "LONG", street }) as Record<string, unknown>;
    expect(out.street).toBe("17 buy / 6 hold / 1 sell · targets $8.15–$64.35, avg $31.09 (as of 12-21) · EPS estimates: none on file");
    expect(streetLine({ street: null })).toBeNull();
  });

  it("carries the EPS estimates, alone on a stock with no targets", () => {
    expect(streetLine({ street, epsEstimate: jabil })).toBe(`17 buy / 6 hold / 1 sell · targets $8.15–$64.35, avg $31.09 (as of 12-21) · EPS estimates: ${estimateText(jabil)}`);
    expect(streetLine({ street: null, epsEstimate: jabil })).toBe(`EPS estimates: ${estimateText(jabil)}`);
  });

  it("keeps one format across the range, and says which way the average moved only with a month of rows", () => {
    const wide = { ...street, targetLow: 88, targetHigh: 156, targetAvg: 110.12 };
    expect(streetLine({ street: wide })).toContain("targets $88–$156, avg $110 (as of");
    expect(streetLine({ street: wide, streetMonthAgo: { ...wide, targetAvg: 98 } })).toContain("avg $110, from $98 a month ago");
    expect(streetLine({ street: wide, streetMonthAgo: wide })).not.toContain("a month ago");
  });

  it("is Wall Street's numbers alone: no room-to-the-floor ratio, the house has no target", () => {
    expect(streetLine({ street, status: "WATCHING", direction: "LONG", price: { current: 23.44 } })).not.toMatch(/room|floor|\d\.\d×/);
  });
});
