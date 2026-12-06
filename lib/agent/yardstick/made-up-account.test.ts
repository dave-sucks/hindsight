/**
 * A committed case carries made-up account figures and none of the owner's
 * own words (the repo is public); a local-* case keeps the account as it
 * was. The fixtures below are invented in the shape the cases carry.
 */
import { readdirSync, readFileSync } from "fs";
import { caseToWrite, madeUpAccount, MADE_UP } from "./made-up-account";

const F = 0.5;

describe("the account's text", () => {
  const SNAPSHOT = [
    "### Portfolio snapshot",
    "Value $120,000.00 · cash $40,000.00 (33.3% of the account)",
    "Today: +0.8% (+$900) · since the start: +20.0% (+$20,000) on $100,000 put in",
    "- MU: 30 shares at $700.00 = $21,000 (17.5%) · day +2.0% (+$412) · since bought at $600.00: +16.7% (+$3,000) · outlook neutral (Neutral at $701 — still a hold.)",
    "- Sell 30 shares of MU, proposed 3 times since Mon, Nov 2 · Secular Compounder. Its reason: \"Micron is down to about $650.\"",
  ].join("\n");

  it("scales the account's dollars and share counts and keeps every price and percent", () => {
    expect(madeUpAccount(SNAPSHOT, F)).toBe([
      "### Portfolio snapshot",
      "Value $60,000.00 · cash $20,000.00 (33.3% of the account)",
      "Today: +0.8% (+$450) · since the start: +20.0% (+$10,000) on $50,000 put in",
      "- MU: 15 shares at $700.00 = $10,500 (17.5%) · day +2.0% (+$206) · since bought at $600.00: +16.7% (+$1,500) · outlook neutral (Neutral at $701 — still a hold.)",
      "- Sell 15 shares of MU, proposed 3 times since Mon, Nov 2 · Secular Compounder. Its reason: \"Micron is down to about $650.\"",
    ].join("\n"));
  });

  it("leaves a company's numbers alone: an insider's shares, its billions, a buy line", () => {
    const company = "Insider selling: an officer liquidated 818 shares at $248.88. FCF of ~$4.3B on a ~$49.7B market cap. A buy line at $39.80. Deboer Scott J (Pres. &amp; Chief Tech &amp; Prod Offr) — -$25.69M · -28,544.572 shares · 3 txn; SMITH (SVP) — -$1.2M · -640 shares.";
    expect(madeUpAccount(company, F)).toBe(company);
  });

  it("scales a share count however it is written, once", () => {
    expect(madeUpAccount("User approved the OPEN proposal, resizing 360→300 shares.", F)).toBe("User approved the OPEN proposal, resizing 180→150 shares.");
    expect(madeUpAccount("Approved the buy, cut from 360 to 300 shares at $38.93", F)).toBe("Approved the buy, cut from 180 to 150 shares at $38.93");
    expect(madeUpAccount("buy 14 sh, placed 11-25 13:40 ET", F)).toBe("buy 7 sh, placed 11-25 13:40 ET");
    expect(madeUpAccount("Approved OPEN on IOT (edited 360→300 sh) — submitted", F)).toBe("Approved OPEN on IOT (edited 180→150 sh) — submitted");
    expect(madeUpAccount("sell 300", F)).toBe("sell 150");
  });

  it("scales the portfolio read, the sizing line and the rooms", () => {
    expect(madeUpAccount("No open positions | value $114163 | $114163 cash | 0% deployed | $456651 buying power | largest: CEG $1,624, WST $872.", F))
      .toBe("No open positions | value $57082 | $57082 cash | 0% deployed | $228326 buying power | largest: CEG $812, WST $436.");
    expect(madeUpAccount("Sized by risk: 1% of $112,240 × 1 (HIGH) = $1,122 at risk over a $69.79 stop distance → 16 shares ($6,638).", F))
      .toBe("Sized by risk: 1% of $56,120 × 1 (HIGH) = $561 at risk over a $69.79 stop distance → 8 shares ($3,319).");
    expect(madeUpAccount("Trade size $10,000; most in one stock $25,000.", F)).toBe("Trade size $5,000; most in one stock $12,500.");
    expect(madeUpAccount("Secular Compounder · 16 sh @ ~$411.93 · pos P&L -$45.76", F)).toBe("Secular Compounder · 8 sh @ ~$411.93 · pos P&L -$22.88");
  });

  it("scales the holding, its floor, its waiting trades and its closed trades as the row says them", () => {
    const row = [
      "31 sh at $600.00 → $700.00 (+16.7%), worth $21,700, 20.0% of the account; bought Oct 15",
      "$700.00, set by the owner Dec 3, was $804: 2.3% below the price; at it the position keeps $640 of gain, 0.6% of the account",
      "$148.00: the price 6.2% under it; at it the position loses $2,318 from cost, 2.2% of the account",
      "$NVDA: No working floor. All $4,580 of the 33 shares is at risk, 4.3% of the $106,000 account. Structure below the $138.81 price: 20-day low $124.50.",
      "At the $148.00 floor, 33 shares bought at an average $218.23 lose $2,318 — 2.2% of the $106,000 account.",
      "sell 33 sh, placed Dec 4 09:02 ET at $150.57: -7.8% since, $388 less on these shares; first proposed Sep 14 at $209.47, 31 sales proposed since",
      "PEAD Specialist's buy of 14 sh ($4,900, 4.6% of the account), placed Nov 25",
      "OTHER SEATS HAVE TRADED IT: PEAD Specialist 2026-10-14 +$444 (+3.8%); Catalyst Event PM 2026-07-17 −$2,290 (-14.3%).",
      "WE HAVE TRADED THIS BEFORE — 1 closed position: bought 2026-04-01 @ $90.00, sold 2026-04-27 @ $118.53 (held 26d) → +$11,652 (+31.7%), exit TARGET.",
      "The holding is worth $9,000 at today's price, and the most this analyst may hold in one stock is $20,000 (the owner's setting).",
    ].join("\n");
    expect(madeUpAccount(row, F)).toBe([
      "16 sh at $600.00 → $700.00 (+16.7%), worth $10,850, 20.0% of the account; bought Oct 15",
      "$700.00, set by the owner Dec 3, was $804: 2.3% below the price; at it the position keeps $320 of gain, 0.6% of the account",
      "$148.00: the price 6.2% under it; at it the position loses $1,159 from cost, 2.2% of the account",
      "$NVDA: No working floor. All $2,290 of the 17 shares is at risk, 4.3% of the $53,000 account. Structure below the $138.81 price: 20-day low $124.50.",
      "At the $148.00 floor, 17 shares bought at an average $218.23 lose $1,159 — 2.2% of the $53,000 account.",
      "sell 17 sh, placed Dec 4 09:02 ET at $150.57: -7.8% since, $194 less on these shares; first proposed Sep 14 at $209.47, 31 sales proposed since",
      "PEAD Specialist's buy of 7 sh ($2,450, 4.6% of the account), placed Nov 25",
      "OTHER SEATS HAVE TRADED IT: PEAD Specialist 2026-10-14 +$222 (+3.8%); Catalyst Event PM 2026-07-17 −$1,145 (-14.3%).",
      "WE HAVE TRADED THIS BEFORE — 1 closed position: bought 2026-04-01 @ $90.00, sold 2026-04-27 @ $118.53 (held 26d) → +$5,826 (+31.7%), exit TARGET.",
      "The holding is worth $4,500 at today's price, and the most this analyst may hold in one stock is $10,000 (the owner's setting).",
    ].join("\n"));
  });

  it("scales our history with the stock as its sentences say it (expert review F2-5)", () => {
    const history = [
      "We hold 93 shares at $318.81, bought Jul 20, 2026.",
      "We traded it before, 2 closed positions: bought Jul 20, 2026 at $318.81 and sold Aug 31, 2026 at $339.69, 42 days later, +$418 (+6.6%), its floor sold it; bought Mar 2, 2026 at $90.00 and sold Mar 3, 2026 at $88.00, 1 day later, −$1,250, the analyst sold it.",
      "Other analysts have traded it: PEAD Specialist, closed Oct 14, 2026, −$675 (−5.1%); Catalyst Event PM, closed Jul 17, 2026, +$2,290.",
      "Prior coverage: 2 prior trades −$832 net, 1 by another analyst.",
    ].join("\n");
    expect(madeUpAccount(history, F)).toBe([
      "We hold 47 shares at $318.81, bought Jul 20, 2026.",
      "We traded it before, 2 closed positions: bought Jul 20, 2026 at $318.81 and sold Aug 31, 2026 at $339.69, 42 days later, +$209 (+6.6%), its floor sold it; bought Mar 2, 2026 at $90.00 and sold Mar 3, 2026 at $88.00, 1 day later, −$625, the analyst sold it.",
      "Other analysts have traded it: PEAD Specialist, closed Oct 14, 2026, −$338 (−5.1%); Catalyst Event PM, closed Jul 17, 2026, +$1,145.",
      "Prior coverage: 2 prior trades −$416 net, 1 by another analyst.",
    ].join("\n"));
  });

  it("in a digest of the account, scales every amount but a price", () => {
    const digest = "### Portfolio digest\nThe account was up 2.7%, or $2,814, and finished at $106,813.96, with the P&L to $5,007.58. Samsara is weak after a price-target cut to $41. An officer sold $4.9 million. Cash is $39,807.56.";
    expect(madeUpAccount({ portfolio_digest: digest }, F).portfolio_digest).toBe(
      "### Portfolio digest\nThe account was up 2.7%, or $1,407, and finished at $53,406.98, with the P&L to $2,503.79. Samsara is weak after a price-target cut to $41. An officer sold $4.9 million. Cash is $19,903.78.",
    );
  });

  it("leaves out the owner's own words on a decline and keeps a paraphrase", () => {
    expect(madeUpAccount("  Declined sell 30 shares by you, Nov 20, 11:37 AM at $608.23: I just don't know what to do.", F))
      .toBe("  Declined sell 15 shares by you, Nov 20, 11:37 AM at $608.23: (the owner's words, left out of a committed case)");
    expect(madeUpAccount("  Declined sell 30 shares by you, Nov 3, 9:52 AM at $208.13: (paraphrased) The owner won't sell at a loss.", F))
      .toBe("  Declined sell 15 shares by you, Nov 3, 9:52 AM at $208.13: (paraphrased) The owner won't sell at a loss.");
    // The row names the owner since expert review F1; a case saved before it still says "by you".
    expect(madeUpAccount("  Declined sell 30 shares by the owner, Nov 20, 11:37 AM at $608.23: I just don't know what to do.", F))
      .toBe("  Declined sell 15 shares by the owner, Nov 20, 11:37 AM at $608.23: (the owner's words, left out of a committed case)");
    expect(madeUpAccount("  Declined sell 30 shares by you, Nov 3, 9:52 AM: not at a loss.", F))
      .toBe("  Declined sell 15 shares by you, Nov 3, 9:52 AM: (the owner's words, left out of a committed case)");
  });

  it("scales a sale's result, what the floors risk and a holding with no floor", () => {
    expect(madeUpAccount("Sold Nov 30 at $250.00 for −$3,000 (−1.2%); you sold it. Since: the stock +3.6% from the sale price.", F))
      .toBe("Sold Nov 30 at $250.00 for −$1,500 (−1.2%); you sold it. Since: the stock +3.6% from the sale price.");
    // The price before the result is never the figure scaled, even when it starts with the same digits.
    expect(madeUpAccount("Sold yesterday at $30.12 for +$30 (+0.4%) on a manual.", F)).toBe("Sold yesterday at $30.12 for +$15 (+0.4%) on a manual.");
    expect(madeUpAccount("If every floor hit now, the account would lose 5.0% ($6,000). Biggest: MU $1,400, CEG $800, PLTR $500. No working floor: MU, about $20,000 held, its $700.00 floor passed; nothing sells it.", F))
      .toBe("If every floor hit now, the account would lose 5.0% ($3,000). Biggest: MU $700, CEG $400, PLTR $250. No working floor: MU, about $10,000 held, its $700.00 floor passed; nothing sells it.");
  });
});

describe("an owner's decline in a stock's Activity", () => {
  const row = (said: string, by = "0f0e0d0c-1111-4222-8333-444455556666") => ({
    type: "PROPOSAL_REJECTED",
    summary: `Rejected CLOSE proposal on MU — "${said.slice(0, 80)}"`,
    rationale: said,
    fieldChanges: { proposal: { to: { status: "REJECTED", quantity: 30, rejectedBy: by, userMessage: said } } },
  });

  it("leaves out the owner's own words, in the title, the reason and the order's record, and says owner for the user id", () => {
    const out = madeUpAccount(row("I just don't know what to do with this one."), F);
    expect(out.summary).toBe("Rejected CLOSE proposal on MU — (the owner's words, left out of a committed case)");
    expect(out.rationale).toBe("(the owner's words, left out of a committed case)");
    expect(out.fieldChanges.proposal.to.userMessage).toBe("(the owner's words, left out of a committed case)");
    expect(out.fieldChanges.proposal.to.rejectedBy).toBe("owner");
    expect(JSON.stringify(out)).not.toMatch(/don't know|0f0e0d0c/);
  });

  it("keeps a paraphrase, and a decline with no words", () => {
    const said = "Declined: the owner will not sell at a loss. (The owner's words, paraphrased.)";
    expect(madeUpAccount(row(said, "owner"), F)).toEqual({ ...row(said, "owner"), fieldChanges: { proposal: { to: { status: "REJECTED", quantity: 15, rejectedBy: "owner", userMessage: said } } } });
    const silent = { type: "PROPOSAL_REJECTED", summary: "Rejected CLOSE proposal on MU", rationale: null };
    expect(madeUpAccount(silent, F)).toEqual(silent);
  });

  it("touches no other row's reason, and no other message", () => {
    const other = { type: "REVIEW", summary: "Reviewed MU", rationale: "Still a hold.", userMessage: "Refresh MU." };
    expect(madeUpAccount(other, F)).toEqual(other);
  });
});

describe("the account's numbers", () => {
  it("scales positions, the capital summary and the analyst's sizes; keeps prices, chart numbers and trigger levels", () => {
    const read = {
      capitalSummary: { totalEquity: 100000, cash: 40000, buyingPower: 200000, dayChange: { dollars: 800, pct: 0.8 }, lifetime: { dollars: 10000, pct: 10, contributed: 90000 }, deployedPct: 60 },
      positions: [{ symbol: "MU", qty: 30, value: 21000, avgCost: 600, currentPrice: 700, unrealizedPnl: 3000, unrealizedPnlPct: 16.7 }],
      technicals: { sma: { d20: { value: 718.72 } }, atr14: { dollars: 66.87 } },
      trigger: { predicate: { value: 8 } },
      savedRow: { equity: 101000, position: { quantity: 1, avgCost: 357.46 } },
      toolCtx: { maxPositionTotal: 25000, maxOpenPositions: 6 },
    };
    expect(madeUpAccount(read, F)).toEqual({
      capitalSummary: { totalEquity: 50000, cash: 20000, buyingPower: 100000, dayChange: { dollars: 400, pct: 0.8 }, lifetime: { dollars: 5000, pct: 10, contributed: 45000 }, deployedPct: 60 },
      positions: [{ symbol: "MU", qty: 15, value: 10500, avgCost: 600, currentPrice: 700, unrealizedPnl: 1500, unrealizedPnlPct: 16.7 }],
      technicals: { sma: { d20: { value: 718.72 } }, atr14: { dollars: 66.87 } },
      trigger: { predicate: { value: 8 } },
      savedRow: { equity: 50500, position: { quantity: 1, avgCost: 357.46 } },
      toolCtx: { maxPositionTotal: 12500, maxOpenPositions: 6 },
    });
  });

  it("reads a fact written as JSON, and writes it back in its own layout", () => {
    const fact = JSON.stringify({ stock: "MU · held", position: { quantity: 30, avgCost: 600 }, said: "  Declined sell 30 shares by you, Nov 3, 9:52 AM at $208.13: no." }, null, 2);
    const after = madeUpAccount({ the_stock: fact }, F).the_stock;
    expect(after).toBe(JSON.stringify({ stock: "MU · held", position: { quantity: 15, avgCost: 600 }, said: "  Declined sell 15 shares by you, Nov 3, 9:52 AM at $208.13: (the owner's words, left out of a committed case)" }, null, 2));
    const quiet = JSON.stringify({ stock: "PANW · watch", price: 396.1 });
    expect(madeUpAccount({ the_stock: quiet }, F).the_stock).toBe(quiet);
  });

  it("reads the book's rows under its heading, and stops the owner's words where the row's text ends", () => {
    const row = (n: number, said: string) => JSON.stringify({ theses: [{ stock: "NVDA · held", history: `Declined sell ${n} shares by you, Nov 3, 9:52 AM at $208.13: ${said}\nFull history: get_theses`, position: `${n} shares at $150.00` }] });
    const book = `## Your book (get_theses)\n2 theses (1 active, 1 watching).\n\n${row(30, "not at a loss")}`;
    expect(madeUpAccount({ the_book: book }, F).the_book)
      .toBe(`## Your book (get_theses)\n2 theses (1 active, 1 watching).\n\n${row(15, "(the owner's words, left out of a committed case)")}`);
  });
});

describe("what the cutter writes", () => {
  const c = { what: "MU", messages: [{ role: "tool", content: [{ output: { value: { data: { positions: [{ qty: 30 }] } } } }] }] };

  it("keeps a local case as it was", () => {
    expect(caseToWrite("local-mu", c, F)).toBe(c);
  });

  it("writes any other with made-up figures and the mark", () => {
    const out = caseToWrite("mu-case", c, F) as typeof c & { accountFigures: string };
    expect(out.accountFigures).toBe(MADE_UP);
    expect(out.messages[0].content[0].output.value.data.positions[0].qty).toBe(15);
  });
});

describe("the committed cases", () => {
  const dir = "scripts/hero-cases";
  const names = readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("local-") && f !== "account-grades.json");

  it.each(names)("%s has made-up account figures, or none to make up", (file) => {
    const c = JSON.parse(readFileSync(`${dir}/${file}`, "utf8")) as { accountFigures?: string };
    if (c.accountFigures) expect(c.accountFigures).toBe(MADE_UP);
    else expect(madeUpAccount(c, F)).toEqual(c);
  });

  // The chip on a recorded get_stock_data result ("2 prior trades +$150 net") is the sum of the trades the same
  // result lists. A chip left as the run saw it, beside trades that were scaled, breaks the sum: nine did, until
  // the scaler read the chip.
  it.each(names)("%s: a chip's net is the sum of the trades listed beside it", (file) => {
    for (const { chip, trades, where } of chipsOf(JSON.parse(readFileSync(`${dir}/${file}`, "utf8")))) {
      const sum = trades.reduce((n, t) => n + t, 0);
      // Each figure was rounded to the dollar after it was scaled.
      expect({ where, chip, off: Math.abs(chip - sum) <= trades.length + 1 }).toEqual({ where, chip, off: true });
    }
  });

  it("the check reads both ways the history has been written, and fails a chip left unscaled", () => {
    const result = (chip: string, history: string) => ({ output: { value: { summary: `[Our history with $MU] ${history} MU is $700.`, data: { tickers: [{ ticker: "MU", summary: `Prior coverage: ${chip}. Micron.` }] } } } });
    const old = "WE HAVE TRADED THIS BEFORE — 2 closed positions: bought 2026-10-01 @ $600.00, sold 2026-10-14 @ $640.00 (held 13d) → +$200 (+6.7%), exit STOP; bought 2026-09-14 @ $650.00, sold 2026-09-25 @ $637.00 (held 11d) → −$50 (-2%), exit STOP. LAST THESIS (th_1): HOLDING LONG.";
    const now = "We traded it before, 2 closed positions: bought Oct 1, 2026 at $600.00 and sold Oct 14, 2026 at $640.00, 13 days later, +$200 (+6.7%), its floor sold it; bought Sep 14, 2026 at $650.00 and sold Sep 25, 2026 at $637.00, 11 days later, −$50 (-2%), its floor sold it. Our thesis on it is a holding: long.";
    for (const history of [old, now]) {
      expect(chipsOf(result("held now, 2 prior trades +$150 net", history))).toEqual([{ where: ".output.value", chip: 150, trades: [200, -50] }]);
      // The chip as the run saw it, beside trades scaled by 0.5.
      const [left] = chipsOf(result("held now, 2 prior trades +$300 net", history));
      expect(Math.abs(left.chip - 150) <= left.trades.length + 1).toBe(false);
    }
    expect(chipsOf(result("1 prior trade −$25 net, last thesis RETIRED (SOLD)", "WE HAVE TRADED THIS BEFORE — 1 closed position: bought 2026-11-23 @ $700.00, sold 2026-11-30 @ $695.00 (held 7d) → −$25 (-0.7%), exit MANUAL."))[0]).toEqual({ where: ".output.value", chip: -25, trades: [-25] });
  });

  // An owner's decline reaches a case as its Activity row. The words are the owner's own.
  it.each(names)("%s: a decline carries a paraphrase or nothing, and no user id", (file) => {
    const raw = readFileSync(`${dir}/${file}`, "utf8");
    expect(raw).not.toMatch(/"(?:rejectedBy|approvedBy)": "[0-9a-f]{8}-[0-9a-f]{4}-/);
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (!x || typeof x !== "object") return;
      const o = x as { type?: unknown; summary?: unknown; rationale?: unknown; fieldChanges?: { proposal?: { to?: { userMessage?: unknown } } } };
      if (o.type === "PROPOSAL_REJECTED") {
        const said = [o.rationale, o.fieldChanges?.proposal?.to?.userMessage].filter((s): s is string => typeof s === "string" && s !== "");
        for (const s of said) expect(s).toMatch(/paraphrased|left out of a committed case/i);
        const quoted = /— "([\s\S]*)"$/.exec(String(o.summary ?? ""))?.[1];
        if (quoted != null) expect(said.some((s) => s.startsWith(quoted))).toBe(true);
      }
      Object.values(o).forEach(walk);
    };
    walk(JSON.parse(raw));
  });
});

/** Each recorded result that carries the prior-coverage chip: its net, and the results of the trades the same result's history lists. */
function chipsOf(c: unknown): Array<{ where: string; chip: number; trades: number[] }> {
  const signed = (sign: string, amount: string) => (sign === "+" ? 1 : -1) * Number(amount.replace(/,/g, ""));
  const out: Array<{ where: string; chip: number; trades: number[] }> = [];
  const walk = (x: unknown, where: string): void => {
    if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${where}[${i}]`));
    if (!x || typeof x !== "object") return;
    const o = x as { summary?: unknown; data?: { tickers?: Array<{ summary?: unknown }> } };
    const chip = /prior trades? ([+−-])\$([\d,]+(?:\.\d+)?) net/.exec(String(o.data?.tickers?.[0]?.summary ?? ""));
    const history = /(?:WE HAVE TRADED THIS BEFORE|We traded it before)[\s\S]*/.exec(String(o.summary ?? ""))?.[0];
    if (chip && history) {
      // The trades end with their sentence: "…, exit STOP. LAST THESIS…", "…, its floor sold it. Our thesis…".
      const listed = history.split(/\. (?=[A-Z])/)[0];
      out.push({ where, chip: signed(chip[1], chip[2]), trades: [...listed.matchAll(/([+−-])\$([\d,]+(?:\.\d+)?)/g)].map((m) => signed(m[1], m[2])) });
    }
    for (const [k, v] of Object.entries(o)) walk(v, `${where}.${k}`);
  };
  walk(c, "");
  return out;
}
