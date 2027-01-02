/** What a discovery run turned down, read from real runs of December 2026: their calls and write-ups, some shortened. */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { refusedSends, turnedDown as readTurnedDown, type DoneRun } from "./turned-down";

/** Company names as saved. */
const COMPANIES = new Map([
  ["AMPL", "Amplitude Inc. Class A Common Stock"],
  ["S", "SentinelOne Inc. Class A Common Stock"],
  ["ATEN", "A10 Networks Inc."],
  ["RBRK", "Rubrik Inc. Class A Common Stock"],
  ["BB", "BlackBerry Limited"],
  ["PRCH", "Porch Group Inc."],
  ["JBL", "Jabil Inc"],
  ["WOR", "Worthington Enterprises Inc"],
  ["CLNE", "Clean Energy Fuels Corp"],
]);
const turnedDown = (r: DoneRun) => readTurnedDown(r, async () => COMPANIES);

const run = (text: string | null, calls: Array<[string, unknown]>, tables: string[] = []): DoneRun => ({
  text,
  toolCalls: calls.map(([tool, input]) => ({ tool, input })),
  steps: [{ toolResults: [{ output: { ok: true, data: { items: [{ kind: "table", rows: tables.map((ticker) => ({ ticker })) }] } } }] }],
});

it("saves each stock it read and didn't send, with the write-up's words on it (Leaders, Dec 21)", async () => {
  const text = [
    "10 stocks in the analyst’s sectors passed the long-uptrend test. The screen left out 0 for having no sector yet.",
    "Sent **NTSK** — nearest playbook is **Momentum-leader flag**. It is the strongest name on the screen, 5.0% below its high and up 306.7 points vs the S&P over 6 months.",
    "Passed the rest near the top because **BRZE** is a deal stock now, not a fresh leader; **NAVN** just came off a sharp earnings gap and is too fresh after we stopped watching it; **AMPL** is strong but less dominant and not as clearly the leader of its group.",
  ].join("\n\n");
  const out = await turnedDown(
    run(text, [
      ["get_stocks", { filters: [{ column: "trend_template", min: 8 }] }],
      ["get_stocks", { detail: "full", tickers: ["NTSK", "AMPL", "BRZE", "NAVN", "RDWR"] }],
      ["get_sec_filings", { symbols: ["NTSK", "AMPL"], forms: ["10-Q"] }],
      ["dispatch_thesis_research", { ticker: "NTSK", brief: "…" }],
    ]),
  );
  expect(out).toEqual([
    { ticker: "AMPL", why: "**AMPL** is strong but less dominant and not as clearly the leader of its group." },
    { ticker: "BRZE", why: "Passed the rest near the top because **BRZE** is a deal stock now, not a fresh leader;" },
    { ticker: "NAVN", why: "**NAVN** just came off a sharp earnings gap and is too fresh after we stopped watching it;" },
    // Read, and the write-up says nothing about it.
    { ticker: "RDWR", why: "" },
  ]);
});

it("keeps the sentences after the one that names the stock (Earnings winners, Dec 16)", async () => {
  const text =
    "Passed **JBL** near the top. The numbers and price reaction were strong enough, but we already dropped it after the September report because that beat was sold hard.";
  expect(await turnedDown(run(text, [["get_stocks", { tickers: ["WOR", "JBL"] }], ["dispatch_thesis_research", { ticker: "WOR" }]]))).toEqual([{ ticker: "JBL", why: text }]);
});

it("takes a stock from the screen that the write-up marks, though no call asked for it by name (Earnings winners, Dec 11)", async () => {
  const text = "1 report passed the screen: **MITK**. I am **not sending it**.";
  expect(await turnedDown(run(text, [["get_stocks", { filters: [] }], ["web_search", {}]], ["MITK"]))).toEqual([{ ticker: "MITK", why: text }]);
});

it("reads no ticker into the S&P or into a plain word a screened stock shares", async () => {
  const text = "PI is up 65.5 points vs the S&P, the best of the **AI hardware** names, and AI demand carries it.";
  const out = await turnedDown(run(text, [["get_stocks", { tickers: ["S", "P", "PI"] }]], ["AI", "S", "P", "PI"]));
  expect(out).toEqual([
    { ticker: "S", why: "" },
    { ticker: "P", why: "" },
    { ticker: "PI", why: text },
  ]);
});

it("finds a stock the write-up calls by its company name (Leaders, Dec 22)", async () => {
  const text = [
    "I passed SentinelOne and Rubrik first. Each is in a straight post-report run with no 20-day base and sitting far above the 50-day.",
    "A10 is the cleanest fundamental story near the top after those two. Revenue grew 23% last quarter on broad demand. But the stock has no base and is nearly 46% above the 50-day, so I passed it too.",
    "The rest near the top failed for the same reason or for business fit. BlackBerry has a real QNX story, but the move is fresh out of earnings and still straight up. Porch and Amplitude have strength, but the business stories are less clear for this analyst.",
  ];
  const first = text[0];
  const last = "Porch and Amplitude have strength, but the business stories are less clear for this analyst.";
  expect(await turnedDown(run(text.join("\n\n"), [["get_stocks", { tickers: ["AMPL", "S", "ATEN", "RBRK", "BB", "PRCH"] }]]))).toEqual([
    { ticker: "AMPL", why: last },
    { ticker: "S", why: first },
    { ticker: "ATEN", why: text[1] },
    { ticker: "RBRK", why: first },
    { ticker: "BB", why: "BlackBerry has a real QNX story, but the move is fresh out of earnings and still straight up." },
    { ticker: "PRCH", why: last },
  ]);
});

it("ends a stock's words where a stock it sent is named by its company", async () => {
  const text = "I passed Jabil on its last report. Worthington is the one I sent.";
  expect(await turnedDown(run(text, [["get_stocks", { tickers: ["WOR", "JBL"] }], ["dispatch_thesis_research", { ticker: "WOR" }]]))).toEqual([{ ticker: "JBL", why: "I passed Jabil on its last report." }]);
});

it("takes no plain word for a company in a paragraph that uses tickers", async () => {
  const text = "I passed **NAVN** tonight. Clean beat-and-raise with revenue up 40%, but it is extended.";
  expect(await turnedDown(run(text, [["get_stocks", { tickers: ["NAVN", "CLNE"] }]]))).toEqual([
    { ticker: "NAVN", why: text },
    { ticker: "CLNE", why: "" },
  ]);
});

it("saves nothing when the screen came back empty, or for a stock whose send was refused", async () => {
  expect(await turnedDown(run("0 of today’s reports passed the PEAD screen, so I sent nothing.", [["get_stocks", { filters: [] }]]))).toEqual([]);
  expect(await turnedDown(run("Over the limit: $ORCL.", [["get_stocks", { tickers: ["ORCL"] }], ["dispatch_thesis_research", { ticker: "orcl" }]], ["ORCL"]))).toEqual([]);
});

describe("the sends a run had refused", () => {
  const sends = (...results: Array<[string, unknown]>) => ({
    steps: [{ toolResults: [{ toolName: "get_stocks", input: { tickers: ["ZS"] }, output: { ok: true } }, ...results.map(([ticker, output]) => ({ toolName: "dispatch_thesis_research", input: { ticker, brief: "…" }, output }))] }],
  });
  const overLimit = { ok: false, error: "You have sent your 1 stock for this run (ZS). Name the rest in your write-up.", retryable: false, sources: [] };
  const outside = { ok: true, summary: "Dispatch refused for $BB: $BB is outside the universe the owner set for PEAD Specialist (sector).", data: { childRunId: null, status: "FAILED", note: "…" } };

  it("reads each once, with the refusal's own words: the run's limit, and the tool's answer with no Writer's run", () => {
    expect(refusedSends(sends(["zs", { ok: true, data: { childRunId: "w_1" } }], ["CRWD", overLimit], ["BB", outside], ["CRWD", overLimit]))).toEqual([
      { ticker: "CRWD", why: overLimit.error },
      { ticker: "BB", why: outside.summary },
    ]);
  });

  it("leaves out a stock a send went through for, On or on Trial, whatever was refused before or after", () => {
    const again = { ok: false, error: "$ZS is already picked this run.", retryable: false, sources: [] };
    const trial = { ok: true, summary: "Saved $ZS as a Trial pick (1 of 3 this run).", data: { items: [] } };
    expect(refusedSends(sends(["ZS", trial], ["ZS", again]))).toEqual([]);
    expect(refusedSends(sends(["BB", outside], ["BB", { ok: true, data: { childRunId: "w_2" } }]))).toEqual([]);
  });
});
