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
import { SETUP_STANDING_RULES } from "@/lib/agent/knowledge/seat-rules";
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
      byIndustry: new Map(),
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
    ["lib/agent/tools/manage-position.ts", ["${args.reason}\\n\\n${addSizingLine}"]],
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
    ["record_run_summary.decision_rationale", wordsOf(props("record_run_summary").decision_rationale)],
    ["record_run_summary.ranked_picks.reasoning", wordsOf(props("record_run_summary").ranked_picks?.items?.properties?.reasoning)],
    ...["company", "core_belief", "opinion", "kpis", "conviction_rationale"].map(
      (f): [string, string] => [`update_thesis.${f}`, wordsOf(props("update_thesis")[f])],
    ),
  ];

  it("the voice rules state the standard and name the shorthand they ban", () => {
    // A note, in three parts (2026-11-04: two to four sentences, about 60 to 90 words, said the way a podcaster would):
    // what happened and what we're doing, then why, then what would change it.
    expect(VOICE_RULES).toContain("Write the way you would say it out loud to a friend who listens to a markets podcast: short sentences, everyday words, the two or three numbers that matter and no others.");
    expect(VOICE_RULES).toContain(`is one paragraph of two to four sentences, about 60 to 90 words, that answers "what's going on with this stock, and what should I do?", in three parts, in this order:`);
    expect(VOICE_RULES).toContain("- The first sentence says what happened and what we are doing about it, in plain words:");
    expect(VOICE_RULES).toContain("- Then why, in one or two sentences, and what you make of it: is this the company, or just its group or the market; does it touch the reason we own it (or watch it); what do you own and are you up or down.");
    // Opinionated: a note takes a view, never only reports.
    expect(VOICE_RULES).toContain("Take a view a listener could disagree with");
    // Not too technical: the neighbor test.
    expect(VOICE_RULES).toContain("if a neighbor who doesn't follow stocks wouldn't know it, use the one they would");
    // GEV and ABBV replays, 10-28: the note listed every break that had not happened.
    expect(VOICE_RULES).toContain("when nothing that would break the case has happened, say so in a few words, never as a list of each thing that hasn't");
    expect(VOICE_RULES).toContain("- The last sentence says what would change the call. A stop or a level goes in this last sentence, and only when the call turns on it");
    // MSFT and GEV, 11-04: ten numbers in a note, three sentences of 50 to 70 words.
    expect(VOICE_RULES).toContain("Numbers: keep the two or three that matter (the move, what you're up or down, the level the call turns on) and drop the rest; a date or a share count isn't one of them.");
    for (const term of ["catalyst", '"thesis intact"', "constructive", "re-rate", "multiple", "risk/reward", "exposure", "positioning"]) expect(VOICE_RULES).toContain(term);
    expect(VOICE_RULES).not.toMatch(/three to six sentences/);
    // The company line and the belief: a company page. The opinion: a buy-side analyst's view at today's price (2026-11-24).
    expect(OPINION_RULES).toContain("The company line and the belief read like a research site's company page: what the company does, and what has to stay true. Sourced, never a trade formula.");
    expect(OPINION_RULES).toContain("The opinion is your full view of the stock at today's price, and the owner and every later run on the stock start from it.");
    // 2026-11-30: every run reads the whole opinion, so it has a length and says each thing once.
    expect(OPINION_RULES).toContain("in about 300 to 450 words, because every run on the stock reads all of it");
    expect(OPINION_RULES).toContain("- Say each thing once.");
    expect(VOICE_RULES).not.toContain("The opinion is your full view");
    expect(VOICE_RULES).toContain("5. Write about the company and the stock, never about the app.");
    // A fired sale's note names the level once, with what it was set to protect (expert review 5.1-2).
    expect(VOICE_RULES).toContain('Name a level once, with what it was set to protect: a note on a fired sale says "it closed under $41.42, where I said the idea was wrong", not "the floor fired".');
    // Always look it up first; no tool name or count in a writing rule (expert review 5.1-4).
    expect(VOICE_RULES).toContain("1. Know why the stock moved before you write: look up its latest news first, and if you still can't say why, say so.");
    expect(VOICE_RULES).not.toMatch(/web_search|One per stock per run/);
    // A trade's reason is the case for the trade, for someone new to the stock (the lead, LUXE Dec 4):
    // the trade and why now, the business with its number, what the price means, where it's wrong in dollars;
    // no process ("it now waits for you") and no absence as a reason ("no fresh bad news").
    expect(VOICE_RULES).toContain("A trade's reason is its own shape.");
    expect(VOICE_RULES).toContain("- Where it's wrong: the price, how far from here, and what this trade loses there, in dollars.");
    expect(VOICE_RULES).toContain('never tell the process ("I proposed the buy; it now waits for you")');
    expect(VOICE_RULES).toContain('Never give something that didn\'t happen as a reason ("no fresh bad news")');
    expect(VOICE_RULES).not.toMatch(/it waits for you"\)|I sent the order to sell/);
    expect(instructionText("how-a-look-ends.md")).toContain('so nobody reads "not a buy" beside a waiting buy or a hold beside a waiting sale');
    for (const term of ["PEAD", "drift", "time-hold", "Trend Template", "setup names", "R/R", "ATR", "ladder", "rung", "fire mode", "slot", "ids"]) expect(VOICE_RULES).toContain(term);
    expect(VOICE_RULES).not.toMatch(/Open with the call/);
  });

  it("every field the owner reads is filled in and carries no shorthand", () => {
    const fields = shown();
    expect(fields.filter(([, words]) => words === "").map(([name]) => name)).toEqual([]);
    expect(fields.flatMap(([name, words]) => shorthand(words).map((s) => `${name}: ${s}`))).toEqual([]);
  });

  it("each note and trade reason leads with the company and points at the rules, and restates no length or tone", () => {
    const notes = shown().filter(([name]) => /\.(rationale|entry_rationale|notes|note|reason|reasoning_summary|decision_rationale)$/.test(name));
    expect(notes).toHaveLength(8);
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
    expect(SAMPLE_PROMPTS.writer()).toMatch(/Business readings only; the triggers hold the\s+price/);
    expect(SAMPLE_PROMPTS.writer()).not.toMatch(/outcome \+ timeframe|price level alone/);
  });

  it("the writer asks for the company line and a belief about the business", () => {
    const writer = SAMPLE_PROMPTS.writer();
    expect(writer).toContain("**company**: what the company sells, to whom, and how it makes money");
    expect(writer).toContain("**core_belief**: why the business is worth owning");
    expect(writer).not.toMatch(/outcome \+ timeframe \+\s+mechanism|which of YOUR\s+SETUPS it is/);
  });

  it("an analyst's standing rules read in plain words (a fired rule's note is an Activity line, and the reason on an Auto-sell)", () => {
    const notes = Object.values(SETUP_STANDING_RULES).flatMap((rules) => (rules ?? []).map((r) => r.rationale));
    expect(notes.length).toBeGreaterThan(5);
    const old = [/\bE\d\b/, /T\+\d/, /tranche/i, /\bseat\b/i, /re-underwrite/i, /catastrophe/i, /structure/i, /\bentry\b/i];
    expect(notes.flatMap((n) => [...shorthand(n), ...old.filter((re) => re.test(n)).map(String)].map((s) => `${n.slice(0, 40)}: ${s}`))).toEqual([]);
  });

  it("the trigger run and the morning run are not told to narrate their triggers", () => {
    expect(SAMPLE_PROMPTS.tactical()).not.toMatch(/Floor stays \$X|RE-LADDER|Not acting\s+yet: <reason>|validation (HOLDS|FAILS)/);
    // PLTR's case, 1 of 3 runs, once "Floor stays $X" went: it tried to move a held stock's sale line down.
    // The run's text says it raises and never lowers; naming the price it would suggest is edit_triggers' description (hold-and-floor-texts.test.ts).
    expect(SAMPLE_PROMPTS.tactical()).toContain("You can raise a floor. Only the owner lowers one.");
    expect(SAMPLE_PROMPTS.daily()).not.toContain("what triggered it");
  });
});
