/**
 * Instructions are markdown files (lib/agent/engine/agents/*.md), and the
 * analyst, the playbooks and the stock's situations are facts the record
 * places in its instructions. This was a move, not an edit: every agent, on
 * every engine fixture case and on its sample day, is sent the same text,
 * character for character, as main before the move
 * (./__fixtures__/requests.golden.json, hashed from ./__fixtures__/sent-requests.ts
 * at d510d495).
 *
 * Reading context by subject, then up-front calls (ER-189), changed the requests
 * CHANGED names, each for its reason; ./three-parts.engine.test.ts pins
 * each change part by part. Every other request is main's, once the action
 * tools' renames (2026-11-18, ./__fixtures__/tool-renames.ts) are undone.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { createHash } from "crypto";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import GOLDEN from "./__fixtures__/requests.golden.json";
import { sentRequests } from "./__fixtures__/sent-requests";
import { withOldToolNames } from "./__fixtures__/tool-renames";
import { AGENTS } from "./agents";
import { importsOf, INSTRUCTIONS_DIR, instructionText } from "./instructions";
import { ownFile } from "./types";
import { DIGEST_CHARS } from "./agents/market-reviewer";
import { WEB_SEARCH_MAX_USES } from "./agents/writer";

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const BOOK = "the morning run's book is in its first message, so its first step reads it there";
const MARKET_NUMBERS = "the post-trade write-up reads the market numbers alone of the Market and portfolio reads, as every run about a thesis does";
const NO_EMPTY_PART = "an analyst with no playbooks gets no playbooks part (it was an empty one: a stray blank line)";
const PLAYBOOKS_AFTER = "the Writer's playbooks follow its document, since the rules are its import (they printed between the rules and the research rules)";
const FIRST_READ = "the Market Reviewer is given what each thesis rests on, and its notes text says what impact and effect are for (2026-11-19)";
const OUTLOOK = "the research rules tell outlook from conviction (2026-11-19); the other Writer cases changed before and carry it too";
const NOT_RATED = "the stock's line says its outlook, and these cases' stocks have none yet (2026-11-20)";
const HOW_A_LOOK_ENDS = "the analysts' runs import how-a-review-ends.md, the chat's line says its tool sets the outlook too, and the Portfolio Manager reads an analyst's rating (2026-11-20)";
const CHANGED: Record<string, string> = {
  "morning.quiet": BOOK,
  "morning.full": BOOK,
  "morning.snapshot_unread": BOOK,
  "morning.filings_unread": BOOK,
  "sample.morning_run": BOOK,
  "trigger.auto_sale": MARKET_NUMBERS,
  "sample.post_trade_writeup": MARKET_NUMBERS,
  "writer.mint_plain": NO_EMPTY_PART,
  "writer.mint_notes_idea": NO_EMPTY_PART,
  "writer.refresh_seed": NO_EMPTY_PART,
  "writer.refresh_promoted": NO_EMPTY_PART,
  "writer.mint_playbooks": PLAYBOOKS_AFTER,
  "writer.refresh_watch": PLAYBOOKS_AFTER,
  "writer.mint_unread_playbooks": PLAYBOOKS_AFTER,
  "sample.writer": PLAYBOOKS_AFTER,
  "sample.market_reviewer": FIRST_READ,
  "writer.refresh_held": OUTLOOK,
  "sample.holding_refresh": OUTLOOK,
  "trigger.trail_sale": NOT_RATED,
  "trigger.buy_on_watch": NOT_RATED,
  "trigger.review_on_watch": NOT_RATED,
  "trigger.trim_principal_note": NOT_RATED,
  "trigger.add_held": NOT_RATED,
  "sample.trigger_run": NOT_RATED,
  "trigger.row_unread": HOW_A_LOOK_ENDS,
  "sample.chat": HOW_A_LOOK_ENDS,
  "sample.portfolio_manager": HOW_A_LOOK_ENDS,
  "sample.portfolio_digest": "the evening summary reports each proposal's reason with no view of its own, is given the Portfolio Manager's write-up, and may search the web (2026-11-23)",
};

/** Agents main never had, so nothing of theirs was hashed. */
/** Cases main was hashed on that no longer exist, each with why. */
const ONE_CHAT = "the chat is one request (ER-189 H): which analysts there are, and the one a chat is pinned to, are its get_analysts read before each message";
const RETIRED: Record<string, string> = {
  "chat.unscoped": ONE_CHAT,
  "chat.unscoped_rooms": ONE_CHAT,
  "chat.pinned": ONE_CHAT,
  "chat.pinned_bare": ONE_CHAT,
};

const NEW: Record<string, string> = {
  chat: "the chat's one case (ER-189 H), in place of its four",
  "sample.after_buy": "After the buy is a new agent (2026-11-19): main never sent it",
  "sample.discovery_earnings_winners": "Earnings winners is a new agent (review 5.9-4, 2026-12-08), in place of the draft Discovery agent: main never sent it",
  "sample.discovery_second_look": "Second look is a new agent (review 5.9-5, 2026-12-09): main never sent it",
  "sample.discovery_leaders": "Leaders is a new agent (review 5.9-6, 2026-12-09): main never sent it",
  "sample.discovery_fda_dates": "FDA dates is a new agent (review 5.9-7, 2026-12-09): main never sent it",
  "sample.discovery_quality_bench": "Quality bench is a new agent (review 5.9-8, 2026-12-09): main never sent it",
  "sample.look_back": "The look back is a new agent (review 12.1, 2026-12-09): main never sent it",
  "sample.desk_review": "The desk review is a new agent (2026-12-17): main never sent it",
  "sample.discovery_fundamental_acceleration": "Fundamental acceleration is a new agent (2027-01-01): main never sent it",
};

describe("instructions are markdown files: a move, not an edit", () => {
  const sent = sentRequests();

  it("covers every case main was hashed on, and every other case is a new agent's", () => {
    expect(Object.keys(sent).filter((n) => !NEW[n]).sort()).toEqual(Object.keys(GOLDEN.hashes).filter((n) => !RETIRED[n]).sort());
    expect(Object.keys(NEW).every((n) => n in sent && !(n in GOLDEN.hashes))).toBe(true);
  });

  // Since the breakout's review (2026-12-03) every case has changed; one left unchanged must still be main's.
  it("every case not named in CHANGED is sent what main sent, character for character", () => {
    for (const name of Object.keys(GOLDEN.hashes).filter((n) => !CHANGED[n] && !RETIRED[n])) expect([name, hash(withOldToolNames(sent[name]))]).toEqual([name, (GOLDEN.hashes as Record<string, string>)[name]]);
  });

  it.each(Object.entries(CHANGED))("%s changed: %s", (name) => {
    expect(hash(sent[name])).not.toBe((GOLDEN.hashes as Record<string, string>)[name]);
  });
});

describe("the instruction files", () => {
  it("each agent has one of its own, and every file it names or imports exists; no file goes unused", () => {
    const named = new Set<string>();
    for (const r of AGENTS) {
      expect([r.id, r.instructions.length]).toEqual([r.id, 1]);
      expect([r.id, ownFile(r)]).toEqual([r.id, `${r.id.replace(/_/g, "-")}.md`]);
      // A file imported by an imported file counts too (how-you-write.md by the rules; opinion-rules.md by the research rules; outlook.md, conviction.md and how-an-opinion-builds.md by how a review ends and the opinion rules).
      const deep = (f: string): string[] => [f, ...importsOf(f).flatMap(deep)];
      for (const e of r.instructions) for (const f of deep(e)) named.add(f);
    }
    expect(readdirSync(INSTRUCTIONS_DIR).filter((f) => f.endsWith(".md")).sort()).toEqual([...named].sort());
  });

  it("an agent's instructions are one file: every agent that writes for you imports the rules, the Writer and the Holding refresh the research rules too, the two runs that trade what holds every time, a stock on the watching playbook and buying, the chat and the Portfolio Manager whether a stock is a buy and how its stop is weighed when it doesn't fit (which buying imports), the agents that read stocks how to read them, and the Market Reviewer how you write", () => {
    const imports = Object.fromEntries(AGENTS.map((r) => [r.id, importsOf(ownFile(r)!)]));
    expect(imports).toEqual({
      // It proposes buys and says approve or decline on the ones that wait, so it judges a buy and a stop that doesn't fit as the two runs that trade do; the triggers are the analyst's, so not the rest of buying.md.
      portfolio_manager: ["is-it-a-buy.md", "stop-doesnt-fit.md", "rules.md", "reading-stocks.md"],
      writer: ["rules.md", "research-rules.md"],
      holding_refresh: ["rules.md", "research-rules.md"],
      trigger_run: ["what-holds.md", "buying.md", "how-a-review-ends.md", "rules.md", "reading-stocks.md"],
      post_trade_writeup: ["rules.md"],
      after_buy: ["rules.md"],
      morning_run: ["what-holds.md", "buying.md", "how-a-review-ends.md", "rules.md", "reading-stocks.md"],
      // How it advises is its own file so an outside app's skill reads the same words (lib/mcp/skills/).
      // Chat can write an opinion (set_conviction), so it reads how one is written (the lead, Dec 4).
      // It moves a stock onto another playbook in the same words the two runs that trade read (the Dec 9 playbook reviews).
      // It proposes buys and judges the ones that wait, so it reads whether a stock is a buy and how a stop that doesn't fit is weighed in the same words.
      chat: ["how-you-advise.md", "what-holds.md", "is-it-a-buy.md", "stop-doesnt-fit.md", "rules.md", "reading-stocks.md", "opinion-rules.md"],
      // Its notes land on a stock's Activity, so it reads how a note is written, and none of the rules for a run that decides (expert review F1-37).
      market_reviewer: ["reading-stocks.md", "how-you-write.md"],
      portfolio_digest: [],
      // Its write-up is read by you, so it reads how to write; it decides no trade (review 5.9-4).
      discovery_earnings_winners: ["how-you-write.md"],
      discovery_second_look: ["how-you-write.md"],
      discovery_leaders: ["how-you-write.md"],
      discovery_fda_dates: ["how-you-write.md"],
      discovery_quality_bench: ["how-you-write.md"],
      discovery_fundamental_acceleration: ["how-you-write.md"],
      // It writes notes on stocks and suggests changes to the owner, so it reads the house rules and how to write (review 12.1).
      // The five agents with get_stocks read how a stock comes to them and when to read it in full (TOOLS.md PR 7, Dec 10).
      look_back: ["rules.md", "reading-stocks.md"],
      // It decides no trade and writes the owner its suggestions, so it reads the house rules and how to write.
      desk_review: ["rules.md"],
    });
    expect(instructionText("writer.md").startsWith(`${instructionText("rules.md")}\n\n${instructionText("research-rules.md")}\n\n## Your job`)).toBe(true);
    expect(instructionText("trigger-run.md").endsWith(`\n\n${instructionText("rules.md")}\n${instructionText("reading-stocks.md")}`)).toBe(true);
    // Only how the stop is weighed is shared: what to do then names withdraw_trade, which the chat lacks, so it stays in buying.md.
    expect(instructionText("buying.md")).toContain(`\n\n${instructionText("stop-doesnt-fit.md")}\n\nWhen the reply to a buy says a normal day can reach its stop`);
    expect(instructionText("stop-doesnt-fit.md")).not.toContain("withdraw_trade");
    // Whether the stock is a buy comes first, before what to do with one that waits.
    expect(instructionText("buying.md").startsWith(`${instructionText("is-it-a-buy.md")}\n\n## When a buy is taken back`)).toBe(true);
  });

  it("is plain text: no ${…} left from a template, and each ends in one newline", () => {
    for (const f of readdirSync(INSTRUCTIONS_DIR).filter((x) => x.endsWith(".md"))) {
      const raw = readFileSync(path.join(INSTRUCTIONS_DIR, f), "utf8");
      expect([f, raw.includes("${")]).toEqual([f, false]);
      expect([f, raw.endsWith("\n") && !raw.endsWith("\n\n")]).toEqual([f, true]);
    }
  });

  it("the numbers written into the text are the ones code enforces", () => {
    // The Portfolio Manager's trades have no count (expert review 5.7-9): its text names none.
    expect(instructionText("portfolio-manager.md")).not.toMatch(/at most \d+ proposals/i);
    // A discovery agent's limit is the owner's (its sheet on the Agents page): its text names no number, its send tool counts.
    expect(instructionText("discovery-earnings-winners.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("discovery-second-look.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("discovery-leaders.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("discovery-fda-dates.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("discovery-quality-bench.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("discovery-fundamental-acceleration.md")).not.toMatch(/send at most \d/i);
    expect(instructionText("research-rules.md")).toContain(`(up to ${WEB_SEARCH_MAX_USES} searches)`);
    expect(instructionText("market-reviewer.md")).toContain(`About ${DIGEST_CHARS.toLocaleString("en-US")} characters in all`);
  });
});
