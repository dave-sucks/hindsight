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
    "Past week: −2.4% (−$2,000) · past month: +1.5% (+$1,800) · past year: the account is under a year old",
    "- MU: 30 shares at $700.00 = $21,000 (17.5%) · day +2.0% (+$412) · since bought at $600.00: +16.7% (+$3,000) · outlook neutral (Neutral at $701 — still a hold.)",
    "- Sell 30 shares of MU, proposed 3 times since Mon, Nov 2 · Secular Compounder. Its reason: \"Micron is down to about $650.\"",
  ].join("\n");

  it("scales the account's dollars and share counts and keeps every price and percent", () => {
    expect(madeUpAccount(SNAPSHOT, F)).toBe([
      "### Portfolio snapshot",
      "Value $60,000.00 · cash $20,000.00 (33.3% of the account)",
      "Today: +0.8% (+$450) · since the start: +20.0% (+$10,000) on $50,000 put in",
      "Past week: −2.4% (−$1,000) · past month: +1.5% (+$900) · past year: the account is under a year old",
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
    // The portfolio read writes it with no space (get-portfolio-context.ts): a holding's line, and its ticker row.
    expect(madeUpAccount("MU LONG 30sh @ $600.00 | now $700.00 (+16.67%) | day +1.2% | since bought +16.67% | 12d held | -1.00% from peak", F))
      .toBe("MU LONG 15sh @ $600.00 | now $700.00 (+16.67%) | day +1.2% | since bought +16.67% | 12d held | -1.00% from peak");
    expect(madeUpAccount("⚠ Price not current · $700.00 (+16.67%) | day +1.2% | 30sh @ $600.00 | 12d held", F)).toBe("⚠ Price not current · $700.00 (+16.67%) | day +1.2% | 15sh @ $600.00 | 12d held");
    expect(madeUpAccount("An officer liquidated 800sh @ $600.00.", F)).toBe("An officer liquidated 800sh @ $600.00.");
  });

  it("scales a proposal's count and dollars as a trade tool's reply and an expired card say them", () => {
    // proposedLine (lib/proposals/maybe-await-approval.ts): the price and our cost stay.
    expect(madeUpAccount("Proposed selling 30 MU at about $700.00, $21,000, up 16.7% from our $600.00: a $3,000 gain on these shares.", F))
      .toBe("Proposed selling 15 MU at about $700.00, $10,500, up 16.7% from our $600.00: a $1,500 gain on these shares.");
    expect(madeUpAccount("Proposed trimming 10 MU at about $540.00, $5,400, down 10.0% from our $600.00: a $600 loss on these shares.", F))
      .toBe("Proposed trimming 5 MU at about $540.00, $2,700, down 10.0% from our $600.00: a $300 loss on these shares.");
    expect(madeUpAccount("Proposed buying 30 BRK.B at about $1,200.00, $36,000.", F)).toBe("Proposed buying 15 BRK.B at about $1,200.00, $18,000.");
    expect(madeUpAccount("Proposed adding 8 MU at about $700.00, $5,600; the holding is up 16.7% from our $600.00.", F)).toBe("Proposed adding 4 MU at about $700.00, $2,800; the holding is up 16.7% from our $600.00.");
    expect(madeUpAccount("Proposed buying back 30 MU; no live price came back, so it is priced at our $600.00 cost.", F)).toBe("Proposed buying back 15 MU; no live price came back, so it is priced at our $600.00 cost.");
    // An expired card's reason, as it was once written.
    expect(madeUpAccount("Proposed 30 MU (CLOSE) — no approve / reject within the expiry window. Original rationale: the case broke.", F))
      .toBe("Proposed 15 MU (CLOSE) — no approve / reject within the expiry window. Original rationale: the case broke.");
    expect(madeUpAccount("Proposed 1,200 IOT (PARTIAL_CLOSE) — no approve / reject within the expiry window.", F)).toBe("Proposed 600 IOT (PARTIAL_CLOSE) — no approve / reject within the expiry window.");
    // Not a count of ours: a company's own proposal.
    expect(madeUpAccount("The board proposed 30 MW of new capacity. Proposed 2026 guidance is $4.1B.", F)).toBe("The board proposed 30 MW of new capacity. Proposed 2026 guidance is $4.1B.");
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
      "31 sh at $600.00 → $700.00 (+16.7%), worth $21,700 (+$3,100), 20.0% of the account; bought Oct 15",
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
      "16 sh at $600.00 → $700.00 (+16.7%), worth $10,850 (+$1,550), 20.0% of the account; bought Oct 15",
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

  it("leaves out the owner's notes in the book the cutter read raw, the cut day's; elsewhere they stay as before", () => {
    const said = "  Note by the owner, Dec 4, 10:00 AM at $91.00: Hold it through the report.\n  Review by its analyst, Dec 3, 8:01 AM at $90.00: Fine.";
    const out = madeUpAccount({ promptArgs: { book: { data: { theses: [{ context: said }] } } }, sentFacts: { the_book: said } }, F);
    expect(out.promptArgs.book.data.theses[0].context).toBe("  Note by the owner, Dec 4, 10:00 AM at $91.00: (the owner's words, left out of a committed case)\n  Review by its analyst, Dec 3, 8:01 AM at $90.00: Fine.");
    expect(out.sentFacts.the_book).toBe(said);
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

describe("a holding's dollars in the row's and the agents' sentences", () => {
  it("scales how far a holding is over its analyst's most in one stock", () => {
    expect(madeUpAccount("20 sh at $500.00 → $600.00 (+20.0%), worth $12,000, 20.0% of the account; $2,000 over this analyst's $10,000 most in one stock, which limits new buys and adds, not a holding's size", F))
      .toBe("10 sh at $500.00 → $600.00 (+20.0%), worth $6,000, 20.0% of the account; $1,000 over this analyst's $5,000 most in one stock, which limits new buys and adds, not a holding's size");
  });

  it("scales a holding's gain and its move on the day, and what a sale made, and leaves the prices alone", () => {
    expect(madeUpAccount("20 sh at $500.00 → $600.00 (+20.0%), worth $12,000 (+$2,000, -$400 on the day), 20.0% of the account", F))
      .toBe("10 sh at $500.00 → $600.00 (+20.0%), worth $6,000 (+$1,000, -$200 on the day), 20.0% of the account");
    expect(madeUpAccount("Sold 450 sh Sep 21 at $16.92, made +$1,158 (+17.9%); its floor sold it.", F))
      .toBe("Sold 225 sh Sep 21 at $16.92, made +$579 (+17.9%); its floor sold it.");
    expect(madeUpAccount("100 sh, bought Jul 17 at $68.84, sold Aug 10 at $62.98, lost $586 (-8.5%), held 24 days", F))
      .toBe("50 sh, bought Jul 17 at $68.84, sold Aug 10 at $62.98, lost $293 (-8.5%), held 24 days");
  });

  it("scales a holding's gain or loss in a note, and leaves a stock's own move alone", () => {
    expect(madeUpAccount("Micron comes ten days before earnings. You own 30 shares, down about $600. If Micron retakes the floor, I hold.", F))
      .toBe("Micron comes ten days before earnings. You own 15 shares, down about $300. If Micron retakes the floor, I hold.");
    expect(madeUpAccount("The stock has failed, so you are down about $1,000 on 200 shares bought at $50.00.", F))
      .toBe("The stock has failed, so you are down about $500 on 100 shares bought at $50.00.");
    expect(madeUpAccount("Around $300 the position was up about $800, or 10%.", F)).toBe("Around $300 the position was up about $400, or 10%.");
    expect(madeUpAccount("MU is down about $40 today on the downgrade.", F)).toBe("MU is down about $40 today on the downgrade.");
    expect(madeUpAccount("You own 30 shares; the stock is up about $5 a share since the report.", F)).toBe("You own 15 shares; the stock is up about $5 a share since the report.");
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
  // the scaler read the chip. Every chip in the case is checked: one with no trades beside it fails.
  it.each(names)("%s: a chip's net is the sum of the trades listed beside it", (file) => {
    const c = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
    const chips = chipsOf(c);
    expect(chips.map((x) => x.at)).toEqual(textWith(c, CHIP));
    for (const { chip, trades, where } of chips) {
      const sum = trades?.reduce((n, t) => n + t, 0) ?? null;
      // Each figure was rounded to the dollar after it was scaled.
      expect({ where, chip, sum, off: trades != null && Math.abs(chip - sum!) <= trades.length + 1 }).toEqual({ where, chip, sum, off: true });
    }
  });

  it("the check reads both ways the history has been written, and fails a chip left unscaled or with no trades beside it", () => {
    const result = (chip: string, history: string) => ({ output: { value: { summary: `[Our history with $MU] ${history} MU is $700.`, data: { tickers: [{ ticker: "MU", summary: `Prior coverage: ${chip}. Micron.` }] } } } });
    const old = "WE HAVE TRADED THIS BEFORE — 2 closed positions: bought 2026-10-01 @ $600.00, sold 2026-10-14 @ $640.00 (held 13d) → +$200 (+6.7%), exit STOP; bought 2026-09-14 @ $650.00, sold 2026-09-25 @ $637.00 (held 11d) → −$50 (-2%), exit STOP. LAST THESIS (th_1): HOLDING LONG.";
    const now = "We traded it before, 2 closed positions: bought Oct 1, 2026 at $600.00 and sold Oct 14, 2026 at $640.00, 13 days later, +$200 (+6.7%), its floor sold it; bought Sep 14, 2026 at $650.00 and sold Sep 25, 2026 at $637.00, 11 days later, −$50 (-2%), its floor sold it. Our thesis on it is a holding: long.";
    const at = ".output.value.data.tickers[0].summary";
    for (const history of [old, now]) {
      expect(chipsOf(result("held now, 2 prior trades +$150 net", history))).toEqual([{ where: ".output.value", at, chip: 150, trades: [200, -50] }]);
      // The chip as the run saw it, beside trades scaled by 0.5.
      const [left] = chipsOf(result("held now, 2 prior trades +$300 net", history));
      expect(Math.abs(left.chip - 150) <= left.trades!.length + 1).toBe(false);
    }
    expect(chipsOf(result("1 prior trade −$25 net, last thesis RETIRED (SOLD)", "WE HAVE TRADED THIS BEFORE — 1 closed position: bought 2026-11-23 @ $700.00, sold 2026-11-30 @ $695.00 (held 7d) → −$25 (-0.7%), exit MANUAL."))[0]).toEqual({ where: ".output.value", at, chip: -25, trades: [-25] });
    // No trades beside it: found, with nothing to sum. And a chip anywhere else in the case is still counted.
    expect(chipsOf(result("2 prior trades +$150 net", "No history."))).toEqual([{ where: ".output.value", at, chip: 150, trades: null }]);
    const elsewhere = { note: "MU: 2 prior trades +$150 net", fact: JSON.stringify({ rows: ["1 prior trade −$25 net"] }) };
    expect(chipsOf(elsewhere)).toEqual([]);
    expect(textWith(elsewhere, CHIP)).toEqual([".note", ".fact«json».rows[0]"]);
  });

  // The portfolio read says each holding's count in its line ("MU LONG 30sh @ $600.00") beside the positions it was
  // written from. A line left as the run saw it, beside a scaled qty, does not match: 48 did not, until the scaler
  // read a count written with no space. Every "Nsh" in the case is checked.
  it.each(names)("%s: a holding's count in the portfolio read is the qty beside it", (file) => {
    const c = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
    const counts = heldCountsOf(c);
    expect(counts.map((x) => x.at)).toEqual(textWith(c, HELD_COUNT));
    for (const { at, said, qty } of counts) expect({ at, said, matches: qty.includes(said) }).toEqual({ at, said, matches: true });
  });

  // An expired card's reason once opened with its count ("Proposed 30 MU (CLOSE) — …"), on a row that keeps the
  // card's quantity. Every one in the case is checked.
  it.each(names)("%s: an expired card's count is its row's quantity", (file) => {
    const c = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
    const cards = proposedCountsOf(c);
    expect(cards.map((x) => x.at)).toEqual(textWith(c, PROPOSED_COUNT));
    for (const { at, said, quantity } of cards) expect({ at, said, quantity }).toEqual({ at, said, quantity: said });
  });

  it("the count checks read a result and a fact stored as JSON text, and fail a count left unscaled", () => {
    const read = (mu: number, card: number) => ({
      positions: [{ symbol: "MU", direction: "LONG", qty: 15 }, { symbol: "CEG", direction: "LONG", qty: 40 }],
      summaryLines: [`MU LONG ${mu}sh @ $600.00 | now $700.00 (+16.67%) | 12d held`, "CEG (Growth) LONG 40sh @ $250.00 | now $260.00", "Open risk now: 2.0% of equity."],
      tickers: [{ ticker: "MU", summary: `$700.00 (+16.67%) | ${mu}sh @ $600.00 | 12d held` }, { ticker: "CEG", summary: "$260.00 (+4.00%) | 40sh @ $250.00 | 3d held" }],
      history: [{ type: "PROPOSAL_EXPIRED", rationale: `Proposed ${card} MU (CLOSE) — no approve / reject within the expiry window.`, fieldChanges: { proposal: { to: { quantity: 15 } } } }],
    });
    const lines = [".summaryLines[0]", ".summaryLines[1]", ".tickers[0].summary", ".tickers[1].summary"];
    for (const [c, into] of [[read(15, 15), ""], [{ the_portfolio: JSON.stringify(read(15, 15)) }, ".the_portfolio«json»"]] as const) {
      expect(heldCountsOf(c).map((x) => x.at)).toEqual(lines.map((l) => into + l));
      expect(textWith(c, HELD_COUNT)).toEqual(lines.map((l) => into + l));
      expect(heldCountsOf(c).every((x) => x.qty.includes(x.said))).toBe(true);
      expect(proposedCountsOf(c)).toEqual([{ at: `${into}.history[0].rationale`, said: 15, quantity: 15 }]);
      expect(textWith(c, PROPOSED_COUNT)).toEqual([`${into}.history[0].rationale`]);
    }
    // As the run saw them, beside figures scaled by 0.5.
    expect(heldCountsOf(read(30, 30)).filter((x) => !x.qty.includes(x.said)).map((x) => x.at)).toEqual([".summaryLines[0]", ".tickers[0].summary"]);
    expect(proposedCountsOf(read(30, 30))).toEqual([{ at: ".history[0].rationale", said: 30, quantity: 15 }]);
    // A count with no positions beside it is found, and checked by nothing.
    const loose = { note: "MU LONG 30sh @ $600.00", reason: "Proposed 30 MU (CLOSE) — expired." };
    expect([heldCountsOf(loose), proposedCountsOf(loose)]).toEqual([[], []]);
    expect([textWith(loose, HELD_COUNT), textWith(loose, PROPOSED_COUNT)]).toEqual([[".note"], [".reason"]]);
  });

  // An owner's decline reaches a case as its Activity row, in a recorded result or in a fact stored as JSON text.
  // The words are the owner's own.
  it.each(names)("%s: a decline carries a paraphrase or nothing, and no user id", (file) => {
    const raw = readFileSync(`${dir}/${file}`, "utf8");
    expect(raw).not.toMatch(/\\?"(?:rejectedBy|approvedBy)\\?": \\?"[0-9a-f]{8}-[0-9a-f]{4}-/);
    for (const { where, said, quoted } of declinesOf(JSON.parse(raw))) {
      for (const s of said) expect({ where, said: NOT_THE_WORDS.test(s) }).toEqual({ where, said: true });
      if (quoted != null) expect({ where, quotes: said.some((s) => s.startsWith(quoted)) }).toEqual({ where, quotes: true });
    }
  });

  it("the decline check opens a fact stored as JSON text, whole or as a line of it", () => {
    const row = (said: string) => ({ type: "PROPOSAL_REJECTED", summary: `Rejected CLOSE proposal on MU — "${said}"`, rationale: said, fieldChanges: { proposal: { to: { userMessage: said } } } });
    const fact = (said: string) => ({ sentFacts: { the_stock: JSON.stringify({ history: [row(said)] }, null, 2), the_book: `## Your book\n1 thesis.\n\n${JSON.stringify({ theses: [{ history: [row(said)] }] })}` } });
    const found = declinesOf(fact("Not at a loss."));
    expect(found.map((d) => d.where)).toEqual([".sentFacts.the_stock«json».history[0]", ".sentFacts.the_book«json».theses[0].history[0]"]);
    expect(found.every((d) => d.said.length === 2 && d.said.every((s) => !NOT_THE_WORDS.test(s)))).toBe(true);
    expect(declinesOf(fact("(paraphrased) The owner won't sell at a loss.")).every((d) => d.said.every((s) => NOT_THE_WORDS.test(s)) && d.quoted != null)).toBe(true);
  });
});

const NOT_THE_WORDS = /paraphrased|left out of a committed case/i;
const CHIP = /prior trades? ([+−-])\$([\d,]+(?:\.\d+)?) net/g;
const HELD_COUNT = /\b(\d+)sh\b/g;
const PROPOSED_COUNT = /\bProposed (\d[\d,]*) [A-Z][A-Z.]{0,5} \(/g;

type Json = Record<string, unknown>;

/**
 * Every object and every piece of text in a case, each with where it is. A fact stored as JSON text (a whole
 * string, or a line of one, as the book's rows are under their heading) is opened and read as what it holds.
 */
function readCase(c: unknown, see: { object?: (o: Json, where: string) => void; text?: (s: string, where: string) => void }): void {
  const walk = (x: unknown, where: string): void => {
    if (typeof x === "string") {
      const opened = (s: string): boolean => {
        if (!/^\s*[[{]/.test(s)) return false;
        try {
          walk(JSON.parse(s), `${where}«json»`);
          return true;
        } catch {
          return false;
        }
      };
      if (opened(x)) return;
      const lines = x.split("\n");
      const rest = lines.length > 1 ? lines.filter((l) => !opened(l)) : lines;
      return see.text?.(rest.join("\n"), where);
    }
    if (Array.isArray(x)) return x.forEach((y, i) => walk(y, `${where}[${i}]`));
    if (!x || typeof x !== "object") return;
    see.object?.(x as Json, where);
    for (const [k, v] of Object.entries(x)) walk(v, `${where}.${k}`);
  };
  walk(c, "");
}

/** Where a shape is written anywhere in a case's text, once for each time. */
function textWith(c: unknown, shape: RegExp): string[] {
  const out: string[] = [];
  readCase(c, { text: (s, where) => out.push(...[...s.matchAll(shape)].map(() => where)) });
  return out;
}

/** Each prior-coverage chip on a recorded result's ticker rows: its net, and the results of the trades the same result's history lists (null when it lists none). */
function chipsOf(c: unknown): Array<{ where: string; at: string; chip: number; trades: number[] | null }> {
  const signed = (sign: string, amount: string) => (sign === "+" ? 1 : -1) * Number(amount.replace(/,/g, ""));
  const out: ReturnType<typeof chipsOf> = [];
  readCase(c, {
    object: (o, where) => {
      const rows = (o.data as { tickers?: unknown } | undefined)?.tickers;
      if (!Array.isArray(rows)) return;
      const history = /(?:WE HAVE TRADED THIS BEFORE|We traded it before)[\s\S]*/.exec(String(o.summary ?? ""))?.[0];
      // The trades end with their sentence: "…, exit STOP. LAST THESIS…", "…, its floor sold it. Our thesis…".
      const listed = history?.split(/\. (?=[A-Z])/)[0];
      rows.forEach((row: { summary?: unknown } | null, i) => {
        for (const chip of String(row?.summary ?? "").matchAll(CHIP)) {
          out.push({ where, at: `${where}.data.tickers[${i}].summary`, chip: signed(chip[1], chip[2]), trades: listed ? [...listed.matchAll(/([+−-])\$([\d,]+(?:\.\d+)?)/g)].map((m) => signed(m[1], m[2])) : null });
        }
      });
    },
  });
  return out;
}

/** Each "Nsh" the portfolio read says, in a holding's line or its ticker row, with the qty its positions give that stock. */
function heldCountsOf(c: unknown): Array<{ at: string; said: number; qty: number[] }> {
  const out: ReturnType<typeof heldCountsOf> = [];
  readCase(c, {
    object: (o, where) => {
      if (!Array.isArray(o.positions)) return;
      const qty = (symbol: string) => (o.positions as Array<{ symbol?: unknown; qty?: unknown }>).filter((p) => p?.symbol === symbol).map((p) => Number(p.qty));
      const lines = Array.isArray(o.summaryLines) ? o.summaryLines : [];
      lines.forEach((line: unknown, i) => {
        // "MU LONG 30sh @ …", or with its analyst on an account-wide read: "MU (Growth) LONG 30sh @ …".
        const m = /([A-Z][A-Z.]*)(?: \([^)]*\))? (?:LONG|SHORT) (\d+)sh\b/.exec(String(line));
        if (m) out.push({ at: `${where}.summaryLines[${i}]`, said: Number(m[2]), qty: qty(m[1]) });
      });
      const rows = Array.isArray(o.tickers) ? o.tickers : [];
      rows.forEach((row: { ticker?: unknown; summary?: unknown } | null, i) => {
        const m = /\b(\d+)sh\b/.exec(String(row?.summary ?? ""));
        if (m) out.push({ at: `${where}.tickers[${i}].summary`, said: Number(m[1]), qty: qty(String(row?.ticker)) });
      });
    },
  });
  return out;
}

/** Each expired card's reason that opens with its count, with the quantity its row keeps. */
function proposedCountsOf(c: unknown): Array<{ at: string; said: number; quantity: unknown }> {
  const out: ReturnType<typeof proposedCountsOf> = [];
  readCase(c, {
    object: (o, where) => {
      const m = /^Proposed (\d[\d,]*) [A-Z][A-Z.]{0,5} \(/.exec(String(o.rationale ?? ""));
      const to = (o.fieldChanges as { proposal?: { to?: { quantity?: unknown } } } | undefined)?.proposal?.to;
      if (m && to) out.push({ at: `${where}.rationale`, said: Number(m[1].replace(/,/g, "")), quantity: to.quantity });
    },
  });
  return out;
}

/** Each owner's decline (a PROPOSAL_REJECTED row): what it says the owner said, and what its title quotes. */
function declinesOf(c: unknown): Array<{ where: string; said: string[]; quoted: string | null }> {
  const out: ReturnType<typeof declinesOf> = [];
  readCase(c, {
    object: (o, where) => {
      if (o.type !== "PROPOSAL_REJECTED") return;
      const order = (o.fieldChanges as { proposal?: { to?: { userMessage?: unknown } } } | undefined)?.proposal?.to;
      out.push({
        where,
        said: [o.rationale, order?.userMessage].filter((s): s is string => typeof s === "string" && s !== ""),
        quoted: /— "([\s\S]*)"$/.exec(String(o.summary ?? ""))?.[1] ?? null,
      });
    },
  });
  return out;
}
