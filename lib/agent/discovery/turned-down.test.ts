/** What a discovery run turned down, read from real runs of December 2026: their calls and write-ups as saved. */
import { turnedDown, type DoneRun } from "./turned-down";

const run = (text: string | null, calls: Array<[string, unknown]>, tables: string[] = []): DoneRun => ({
  text,
  toolCalls: calls.map(([tool, input]) => ({ tool, input })),
  steps: [{ toolResults: [{ output: { ok: true, data: { items: [{ kind: "table", rows: tables.map((ticker) => ({ ticker })) }] } } }] }],
});

it("saves each stock it read and didn't send, with the write-up's words on it (Leaders, Dec 21)", () => {
  const text = [
    "10 stocks in the analyst’s sectors passed the long-uptrend test. The screen left out 0 for having no sector yet.",
    "Sent **NTSK** — nearest playbook is **Momentum-leader flag**. It is the strongest name on the screen, 5.0% below its high and up 306.7 points vs the S&P over 6 months.",
    "Passed the rest near the top because **BRZE** is a deal stock now, not a fresh leader; **NAVN** just came off a sharp earnings gap and is too fresh after we stopped watching it; **AMPL** is strong but less dominant and not as clearly the leader of its group.",
  ].join("\n\n");
  const out = turnedDown(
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

it("keeps the sentences after the one that names the stock (Earnings winners, Dec 16)", () => {
  const text =
    "Passed **JBL** near the top. The numbers and price reaction were strong enough, but we already dropped it after the September report because that beat was sold hard.";
  expect(turnedDown(run(text, [["get_stocks", { tickers: ["WOR", "JBL"] }], ["dispatch_thesis_research", { ticker: "WOR" }]]))).toEqual([{ ticker: "JBL", why: text }]);
});

it("takes a stock from the screen that the write-up marks, though no call asked for it by name (Earnings winners, Dec 11)", () => {
  const text = "1 report passed the screen: **MITK**. I am **not sending it**.";
  expect(turnedDown(run(text, [["get_stocks", { filters: [] }], ["web_search", {}]], ["MITK"]))).toEqual([{ ticker: "MITK", why: text }]);
});

it("reads no ticker into the S&P or into a plain word a screened stock shares", () => {
  const text = "PI is up 65.5 points vs the S&P, the best of the **AI hardware** names, and AI demand carries it.";
  const out = turnedDown(run(text, [["get_stocks", { tickers: ["S", "P", "PI"] }]], ["AI", "S", "P", "PI"]));
  expect(out).toEqual([
    { ticker: "S", why: "" },
    { ticker: "P", why: "" },
    { ticker: "PI", why: text },
  ]);
});

it("saves nothing when the screen came back empty, or for a stock whose send was refused", () => {
  expect(turnedDown(run("0 of today’s reports passed the PEAD screen, so I sent nothing.", [["get_stocks", { filters: [] }]]))).toEqual([]);
  expect(turnedDown(run("Over the limit: $ORCL.", [["get_stocks", { tickers: ["ORCL"] }], ["dispatch_thesis_research", { ticker: "orcl" }]], ["ORCL"]))).toEqual([]);
});
