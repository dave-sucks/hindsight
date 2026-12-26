/**
 * voice.test.ts — what the account owner reads is written in one voice
 * (lib/agent/voice.ts).
 *
 * Built from real production inputs: the Visa and AGIO buys (2026-10-05) and
 * Samsara's automatic floor sale (09-25). Each assertion below failed on
 * main, where the same inputs printed the old wording.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asSchema, zodSchema } from "ai";
import { createResearchTools } from "@/lib/agent/tools";
import { makeSubmitThesisTool } from "@/lib/agent/run-thesis-writer";
import { SAMPLE_PROMPTS } from "@/lib/agent/__fixtures__/sample-prompts";
import { instructionText } from "@/lib/agent/engine/instructions";

/** The writing rules: rules.md from its "## How you write" heading, after the heading. */
const VOICE_RULES = instructionText("rules.md").split("\n\n## How you write\n\n")[1];
/** How the company line and the opinion are written: its own file since expert review 5.1-5, read by the four agents that write one. */
const OPINION_RULES = instructionText("opinion-rules.md");
import { sizeBuy, sizeAdd } from "@/lib/agent/position-sizing";
import { heatLine, type OpenRisk } from "@/lib/agent/portfolio-risk";
import { computeRegime } from "@/lib/agent/regime";
import { autoTradeLine } from "@/lib/agent/triggers/do-it";
import type { IndicatorSnapshot } from "@/lib/market-data/indicator-snapshot";

/** Words the rules forbid, in the forms the old text used them. */
const ANALYST_TALK = [/\b[A-Z]{2,}_[A-Z_]+\b/, /\[Belief unchanged/, /\bseat\b/i, /\bthe principal\b/i, /\bOVER the cap\b/, /stop distance/, /\(HIGH\)|\(MEDIUM\)/];
const plain = (text: string) => ANALYST_TALK.filter((re) => re.test(text)).map(String);

describe("every agent's text carries the rules, once", () => {
  beforeAll(() => jest.useFakeTimers({ now: new Date("2026-10-01T12:00:00Z") }));
  afterAll(() => jest.useRealTimers());

  for (const name of Object.keys(SAMPLE_PROMPTS) as Array<keyof typeof SAMPLE_PROMPTS>) {
    it(name, () => {
      expect(SAMPLE_PROMPTS[name]().split(VOICE_RULES).length - 1).toBe(1);
    });
  }
});

describe("the lines the app writes under a buy", () => {
  it("a full buy, a half buy and an add say their dollars and where they came from, in plain words (g-sizing-ways)", () => {
    const lines = [
      (sizeBuy({ tradeSize: 10_000, maxPositionTotal: 20_000, size: "full", price: 368.9 }) as { line: string }).line,
      (sizeBuy({ tradeSize: 10_000, maxPositionTotal: 20_000, size: "half", price: 31.38 }) as { line: string }).line,
      (sizeBuy({ tradeSize: 10_000, maxPositionTotal: 8_000, size: "full", price: 368.9 }) as { line: string }).line,
      (sizeAdd({ tradeSize: 10_000, maxPositionTotal: 20_000, heldValue: 17_000, price: 50 }) as { line: string }).line,
    ];
    expect(lines).toEqual([
      "A full buy: $10,000, this analyst's trade size, about 27 shares.",
      "A half buy: $5,000, half this analyst's $10,000 trade size, about 159 shares.",
      "A full buy would be $10,000; capped at the most this analyst may hold in one stock, $8,000: about 21 shares.",
      "Add: $3,000, the room left under the most this analyst may hold in one stock ($20,000); half the $10,000 trade size would be $5,000.",
    ]);
    for (const line of lines) expect(plain(line)).toEqual([]);
  });

  it("Visa, 2026-10-05: the open-risk line", () => {
    const open: OpenRisk = {
      riskDollars: 9_746,
      riskPct: 8.5,
      perName: [
        { symbol: "ASML", riskDollars: 1_429 },
        { symbol: "NVDA", riskDollars: 1_268 },
        { symbol: "GEV", riskDollars: 1_117 },
      ],
      unstopped: [],
      held: [],
    };
    const line = heatLine(open, 114_480, 672.3);
    expect(line).toBe("If every floor hit after this buy, the account would lose 9.1% ($10,418). Biggest: ASML $1,429, NVDA $1,268, GEV $1,117.");
    expect(plain(line)).toEqual([]);
  });

  it("Visa, 2026-10-05: the market line", () => {
    const snap = (close: number, s50: number, s200: number) =>
      ({ asOf: "2026-10-02", sma: { 20: null, 50: s50, 150: null, 200: s200 }, closes: [close] }) as unknown as IndicatorSnapshot;
    // The reading and how far SPY is from each average; a risk-on market changes no buy's size, so the line says nothing of it (expert review 2.3).
    const r = computeRegime(snap(769.64, 763.7, 720.47))!;
    expect(r.line).toBe("Market risk-on: SPY $769.64 is 0.8% over its 50-day ($763.70) and 6.8% over its 200-day ($720.47).");
    expect(plain(r.line)).toEqual([]);
  });
});

describe("Samsara, 2026-09-25: the automatic floor sale", () => {
  it("the app writes one plain line until the analyst's write-up replaces it; no ask count, no line to move", () => {
    const line = autoTradeLine({ action: "EXIT", predicate: { watch: "price", is: "below", value: 41.42 } } as never);
    expect(line).toBe('Your "Sell if below $41.42" came true. It\'s set to Auto-sell.');
    expect(line).not.toMatch(/ask|move the line|no analyst|recent low/i);
  });
});

describe("the old wording is gone from every line the app writes for the owner", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
  const cases: Array<[string, string[]]> = [
    ["lib/agent/tools/update-thesis.ts", ["[Belief unchanged: ${"]],
    ["lib/proposals/execute.ts", ["User approved the ${intent}", "Alpaca order id ${"]],
    ["lib/proposals/thesis-flips.ts", ["Entry filled at $", "the watchlist row is now a live position"]],
    ["lib/inngest/functions/proposal-expiry.ts", ["no approve / reject within the expiry window", "Original rationale:"]],
    ["lib/inngest/functions/reconcile-orders.ts", ["Once the stock is owned the buy price is what was paid, not the plan."]],
    ["lib/agent/system-prompts/intraday-tactical.ts", ["ladder intact:", "level no longer holds at\n           execution time", "False fire."]],
    // 2026-10-29: no Activity line carries a paragraph the app wrote. These
    // led the sheet (GEV's expiry) or reached the agents as an analyst's note.
    ["lib/inngest/functions/proposal-expiry.ts", ["expired without an answer", "Its reason:"]],
    ["lib/proposals/execute.ts", ["You approved the", "User rejected the ${intent} proposal without a written reason"]],
    ["lib/proposals/thesis-flips.ts", ["Bought on your approval", "Profit-take. Position closed", "Protective exit on price", "Position closed. Reason:", "Close proposal approved. Reason:"]],
    ["lib/inngest/functions/reconcile-orders.ts", ["Now that we own it, the buy price on the thesis is what we paid", "The automatic stop moves with it"]],
    ["lib/agent/record-buy-blocked.ts", ["Nothing is wrong with the plan; the analyst has no room"]],
    ["lib/agent/triggers/filled.ts", ["is a one-time order: it came off the stock"]],
    ["lib/agent/triggers/stop-watching.ts", ["was removed: ", "re-price it if the setup comes back"]],
    ["lib/trading/after-buy.ts", ["the next run will set it"]],
    ["lib/actions/thesis-edit.ts", ["You added this trigger:", "You changed this trigger to:", "You removed this trigger:", "Removed in the cleanup of copied rules:"]],
    ["lib/actions/promote-analyst.actions.ts", ["Administrative transition, not a thesis decision", "Demote-while-PROMOTED downgrade"]],
    ["lib/actions/analyst.actions.ts", ["Analyst was created with this ticker on the suggested watchlist", "Editor removed this ticker from the analyst's watchlist.", "Updated via editor"]],
    // 2026-10-30: a proposal's reason is the analyst's words alone. The sizing and a corrected sale label go to the agent.
    ["lib/agent/tools/sell.ts", ["closed by agent — reason:"]],
    ["lib/actions/closeTrade.actions.ts", ["Automated ${reason} exit"]],
    ["lib/agent/tools/place-trade.ts", ["[proposalRationale, sizingNotes"]],
    ["lib/trading/change-position.ts", ["${args.reason}\\n\\n${addSizingLine}"]],
  ];
  for (const [path, phrases] of cases) {
    it(path, () => {
      const src = read(path);
      expect(phrases.filter((p) => src.includes(p))).toEqual([]);
    });
  }
});

/**
 * The standard (2026-10-20): the company and the stock first, then the
 * decision in the owner's dollars; a trigger is context, never the reason;
 * none of our shorthand. IOT's note that day led with its holding style and
 * its belief was a price path, because the field texts asked for that.
 */
describe("the field texts ask for the standard, and carry none of our shorthand", () => {
  type Prop = { description?: string; anyOf?: Prop[]; items?: { properties?: Record<string, Prop> } } | undefined;
  const wordsOf = (p: Prop): string => p?.description ?? p?.anyOf?.find((m) => m?.description)?.description ?? "";
  const SHORTHAND = [/\bPEAD\b/, /drift/i, /time-hold/i, /trend template/i, /\bR\/R\b/, /\bATR\b/, /ladder/i, /\brungs?\b/i, /fire.mode/i, /\bslot\b/i, /\b[A-Z]+_[A-Z_]+\b/];
  const shorthand = (text: string) => SHORTHAND.filter((re) => re.test(text)).map(String);

  // update_thesis is read through the writer's door (it carries every field), write_note through a run's (the analyst's note); the rest through the chat's.
  const props = (tool: string): Record<string, Prop> => {
    const runMode = tool === "update_thesis" ? "THESIS_WRITER" : tool === "write_note" ? "MORNING_PLAN" : "PRINCIPAL_CHAT";
    const all = createResearchTools({ runId: "r", userId: "u", accountId: "a", analystId: "an", runMode, runEnvironment: "PAPER" } as never) as Record<string, { inputSchema: unknown }>;
    return (zodSchema(all[tool].inputSchema as never).jsonSchema as { properties: Record<string, Prop> }).properties;
  };
  const submit = (): Record<string, Prop> =>
    (asSchema(makeSubmitThesisTool({ ticker: "X" } as never).inputSchema as never).jsonSchema as { properties: Record<string, Prop> }).properties;

  const shown = (): Array<[string, string]> => [
    ["update_thesis.rationale", wordsOf(props("update_thesis").rationale)],
    ["place_trade.entry_rationale", wordsOf(props("place_trade").entry_rationale)],
    ["sell.note", wordsOf(props("sell").note)],
    ["add.note", wordsOf(props("add").note)],
    ["write_note.note", wordsOf(props("write_note").note)],
    ["record_thesis.reasoning_summary", wordsOf(props("record_thesis").reasoning_summary)],
    ["submit_thesis.rationale", wordsOf(submit().rationale)],
    ...["company", "core_belief", "opinion", "kpis", "conviction_rationale"].map(
      (f): [string, string] => [`update_thesis.${f}`, wordsOf(props("update_thesis")[f])],
    ),
  ];

  it("the voice rules state the standard: who reads it, a note's three parts, a trade's reason, one test for any word and one example (expert review F1-18)", () => {
    // A note, in three parts (2026-11-04: two to four sentences, about 60 to 90 words): what happened and what we're doing, then why, then what would change it.
    expect(VOICE_RULES).toContain("Write the way you would say it out loud to a friend who follows the market a little: short sentences, everyday words, the two or three numbers that matter.");
    // ER-130: the one-line case opens the rule; said after it, 0 of 6 repeat fires wrote one line.
    expect(VOICE_RULES).toContain("With nothing new, even on a repeat fire, a note is one line: what fired and what stands. Otherwise one paragraph of two to four short sentences, 60 to 90 words in all.");
    // 2026-12-07 (expert review F3): 0 of 16 notes fit, 95 to 160 words in 3 to 5 sentences joined by semicolons.
    expect(VOICE_RULES).toContain("One thought a sentence: a sentence that needs a semicolon is two, and a fifth means something comes out.");
    // Always look it up first; no tool name or count in a writing rule (expert review 5.1-4).
    expect(VOICE_RULES).toContain("First, what happened to the company or the stock (or that you can't find why it moved) and what you are doing about it.");
    expect(VOICE_RULES).toContain("Then why: the company, its group or the market, and whether it touches the reason we own it.");
    expect(VOICE_RULES).toContain("Last, what would change the call, with a price only if the call turns on it.");
    // Opinionated: a note takes a view, never only reports. It says what changed, not what is the same (GEV and ABBV replays, 10-28).
    expect(VOICE_RULES).toContain("Take a view the owner could disagree with. Say what changed since your last note, not what is the same.");
    // One test for any word, the neighbor's. The two lists of about sixty banned words are gone: a list teaches the words,
    // and most of them reached the agent from our own facts. The scans below hold what is written to the same standard as before.
    expect(VOICE_RULES).toContain("If a neighbor who doesn't follow stocks wouldn't know a word, use the one they would; traders' slang fails it too.");
    // ABBV, Dec 10: the waiting buy's note read "the waiting half buy", "in this tape", "the analyst's floor" and an
    // unexplained "Latent Labs partnership". The agents had the dollars, the price and the news; they wrote our names for them.
    expect(VOICE_RULES).toContain('Say what the app\'s names mean: not "a half buy" but its dollars, what they are half of, and why; not "the floor" but its price and what it is.');
    expect(VOICE_RULES).toContain("Say what a company, deal or drug you name is.");
    for (const term of ["PEAD", "Trend Template", "R/R", "ATR", "ladder", "fire mode", "catalyst", "re-rate", "risk/reward", "read-through"]) expect([term, VOICE_RULES.includes(term)]).toEqual([term, false]);
    expect(VOICE_RULES).not.toMatch(/three to six sentences|web_search|One per stock per run|Open with the call|I sent the order to sell/);
    // A trade's reason is the case for the trade, for someone new to the stock (the lead, LUXE Dec 4).
    expect(VOICE_RULES).toContain("A trade's reason is the case for the trade, for someone seeing the stock for the first time: the trade and why now; what the business is doing, with its number; why this price is the buy or the sale; where it is wrong and what that costs in dollars.");
    expect(VOICE_RULES).toContain("Write about the company, never about the app or your own checking.");
    // LUXE, Dec 4: the reason is the case, never the run's log or the process the card shows.
    expect(VOICE_RULES).toContain('It is the case, never a log of your run or the process the proposal already shows ("it now waits for you").');
    // GEV and ABBV replays, 10-28: nothing that didn't happen is a reason, and nothing broken is said in a few words.
    expect(VOICE_RULES).toContain('Never give something that didn\'t happen as a reason ("no fresh bad news"); when nothing broke, say so in a few words.');
    expect(VOICE_RULES).toContain("Only a trade the broker filled is one you made; when the trade tool refused a trade, your note says what it reported and what you did instead.");
    // One example, the note the replay scores (voice.msft-replay.test.ts).
    expect(VOICE_RULES.split("A note, for an invented company:").length - 1).toBe(1);
    // 2026-12-17: +356, the owner reads a run as it goes: a sentence or two with each tool call, and they are the one place to say what you are checking.
    // 2026-12-21: the one-line note has its example too: none of 103 notes since Dec 14 was the line the rule asks for.
    expect(VOICE_RULES).toContain('With nothing new, the whole note: "Northwind is at $41,');
    expect(instructionText("how-you-write.md").length).toBeLessThan(2_850);
    expect(VOICE_RULES).toContain("With each tool call, write a sentence or two: what you just learned, what you will check next and why, and the view you are forming.");
    expect(VOICE_RULES).toContain("These lines may be about your own checking; a note and a trade's reason never are.");
    expect(instructionText("how-a-review-ends.md")).toContain('With nothing new, the one line is the note and "unchanged" is its verdict.');
    expect(instructionText("how-a-review-ends.md")).toContain('so nobody reads "not a buy" beside a waiting buy or a hold beside a waiting sale');
    // The company line and the belief: a company page. The opinion: a buy-side analyst's view at today's price (2026-11-24).
    expect(OPINION_RULES).toContain("The company line and the belief read like a research site's company page: what the company does, and what has to stay true. Sourced, never a trade formula.");
    expect(OPINION_RULES).toContain("The opinion is your full view of the stock at today's price, and the owner and every later run on the stock start from it.");
    // 2026-11-30: every run reads the whole opinion, so it has a length and says each thing once; 2026-12-18 (ER-217): shorter; 2026-12-22 (ER-263): the length is said once, in the file a review reads too; 2026-12-23: up to about 400 words, the length of the good ones.
    expect(OPINION_RULES).toContain("because every run on the stock reads all of it and the runs that look later build on it");
    const builds = instructionText("how-an-opinion-builds.md");
    expect(builds).toContain("A first opinion runs up to about 400 words, and after that it grows only with what is still open");
    for (const words of [OPINION_RULES, instructionText("how-a-review-ends.md")]) {
      expect(words.split(builds)).toHaveLength(2);
      expect(words.split("about 400 words")).toHaveLength(2);
    }
    expect(OPINION_RULES).toContain("- Say each thing once.");
    expect(VOICE_RULES).not.toContain("The opinion is your full view");
  });

  it("every field the owner reads is filled in and carries no shorthand", () => {
    const fields = shown();
    expect(fields.filter(([, words]) => words === "").map(([name]) => name)).toEqual([]);
    expect(fields.flatMap(([name, words]) => shorthand(words).map((s) => `${name}: ${s}`))).toEqual([]);
  });

  it("each note and trade reason leads with the company and points at the rules, and restates no length or tone", () => {
    const notes = shown().filter(([name]) => /\.(rationale|entry_rationale|notes|note|reason|reasoning_summary|decision_rationale)$/.test(name));
    expect(notes).toHaveLength(7);
    for (const [name, words] of notes) {
      const company = name.endsWith("decision_rationale") ? /what moved the stocks/ : /company/;
      expect([name, company.test(words), /How you write/.test(words)]).toEqual([name, true, true]);
      // 2026-11-04: the length and the first-sentence rule are written once, in the rules.
      expect([name, /first sentence|sentences|words long/.test(words)]).toEqual([name, false]);
    }
  });

  it("the belief is why the business is worth owning, never a price path", () => {
    const words = wordsOf(props("update_thesis").core_belief);
    expect(words).toMatch(/Why the business is worth owning, in two or three plain sentences: what it does well and what has to stay true/);
    expect(words).toMatch(/never the trade: no stock price, no target, no dates/);
    expect(wordsOf(submit().core_belief)).toBe(words);
  });

  // IOT, 2026-11-04: the field's own example was "a close below the 50-day average", and the Writer wrote a swing low with volume.
  it("the KPIs are the business, never a stock price, in every text the Writer reads", () => {
    const words = wordsOf(props("update_thesis").kpis);
    expect(words).toMatch(/Business readings only, never a stock price: the triggers hold the price/);
    expect(words).not.toMatch(/a close below/i);
    expect(wordsOf(submit().kpis)).toBe(words);
    // Said once, on the field: the research rules' list of what to save is gone (expert review F1-7).
    expect(SAMPLE_PROMPTS.writer()).not.toMatch(/Business readings only; the triggers hold the\s+price/);
    expect(SAMPLE_PROMPTS.writer()).not.toMatch(/outcome \+ timeframe|price level alone/);
  });

  it("the save's fields ask for the company line and a belief about the business; the Writer's text lists no field a second time (expert review F1-7)", () => {
    const writer = SAMPLE_PROMPTS.writer();
    expect(wordsOf(submit().company)).toContain("What the company sells, to whom, and how it makes money");
    expect(wordsOf(submit().core_belief)).toContain("Why the business is worth owning");
    expect(writer).toContain("A new thesis carries every field, on a LONG or a SHORT; each field says what it holds.");
    expect(writer).not.toMatch(/\*\*company\*\*|\*\*core_belief\*\*|outcome \+ timeframe \+\s+mechanism|which of YOUR\s+SETUPS it is/);
  });

  it("the trigger run and the morning run are not told to narrate their triggers", () => {
    expect(SAMPLE_PROMPTS.tactical()).not.toMatch(/Floor stays \$X|RE-LADDER|Not acting\s+yet: <reason>|validation (HOLDS|FAILS)/);
    // PLTR's case, 1 of 3 runs, once "Floor stays $X" went: it tried to move a held stock's sale line down.
    // Who may lower a floor is a fact among the analyst's rules, from the owner's setting (expert review F1-21, hold-and-floor-texts.test.ts).
    expect(SAMPLE_PROMPTS.tactical()).toContain("Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.");
    expect(SAMPLE_PROMPTS.tactical()).not.toContain("Only the owner lowers one.");
    expect(SAMPLE_PROMPTS.daily()).not.toContain("what triggered it");
  });
});
