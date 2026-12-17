/**
 * The agent engine builds an agent's request from its record: its
 * instructions, its context and its tools, the message last
 * (docs/plans/AGENT_ENGINE.md). Moving an agent onto the three parts changes
 * no words except the moves the plan names, and these tests prove it agent by
 * agent: each request is the golden its old builder sent, with only those
 * moves made.
 *
 * The goldens were frozen from the old builders on the stand-in book
 * (lib/agent/__fixtures__): ./__fixtures__/*.golden.json.
 */
import { withThreeNewStocks, withWaitingFirstSentence } from "./__fixtures__/tools-pr2-text";
import { withToolsPr7Manager } from "./__fixtures__/tools-pr7-text";
import { withNoWatchCapManager } from "./__fixtures__/no-watch-cap-text";
import { withAnalystsTableManager } from "./__fixtures__/analysts-table-text";
import { withOneSnapshot, withOnceDigest, withOnceManager, withOnceReviewer } from "./__fixtures__/er-150-once-text";
import { withOwnersMoveRules } from "./__fixtures__/holding-none-text";
import { withF1ManagerOwn, withF1ReviewerOwn } from "./__fixtures__/review-f1-rules-text";
import { withF3ReviewerMoves, withF3ReviewerRatings, withReviewerHeadlines, withReviewerPremarket, withReviewerStockTable } from "./__fixtures__/review-f3-reviewer-text";
import { instructionText } from "./instructions";
import { answered } from "./calls";
import { z } from "zod";
import { withReview25 } from "./__fixtures__/review-2-5-text";
import { withNewToolNames } from "./__fixtures__/tool-renames";
import { withReview51Rules } from "./__fixtures__/review-5-1-text";
import { withReview45Rules } from "./__fixtures__/review-4-5-text";
import { withThesisFields } from "./__fixtures__/thesis-fields-text";
import { withReview02 } from "./__fixtures__/review-0-2-text";
import { withReview04 } from "./__fixtures__/review-0-4-text";
import { withStyleManager } from "./__fixtures__/style-rules-text";
import { withSizingManager } from "./__fixtures__/sizing-text";
import { withReview23 } from "./__fixtures__/review-2-3-text";
import { withReview58 } from "./__fixtures__/review-5-8-text";
import { withMarketNote } from "./__fixtures__/market-note-text";
import { fundsBoardText } from "@/lib/market-data/funds-board";
import { STANDIN_FUNDS_BOARD } from "@/lib/market-data/__fixtures__/funds-board-standin";
import { withEr150MarketManager, withEr150MarketReviewer, withoutReportsLine } from "./__fixtures__/er-150-market-text";
import { withEr187Releases } from "./__fixtures__/er-187-releases-text";
import { withReview110Manager } from "./__fixtures__/review-1-10-text";
import { withGroupStrength } from "./__fixtures__/group-strength-text";
import { withSectorNames, withReview114Manager } from "./__fixtures__/review-1-14-text";
import { withWhoMovesManager } from "./__fixtures__/who-moves-text";
import { withReview57Manager } from "./__fixtures__/review-5-7-text";
import { withApprovalSwitchManager } from "./__fixtures__/approval-switch-text";
import { withFitsNowManager } from "./__fixtures__/fits-now-text";
import { withManagerWithdraw } from "./__fixtures__/manager-withdraw-text";
import { withQueueNotes } from "./__fixtures__/queue-notes-text";
import GOLDEN from "./__fixtures__/portfolio-manager.golden.json";
import DIGEST_GOLDEN from "./__fixtures__/portfolio-digest.golden.json";
import REVIEWER_GOLDEN from "./__fixtures__/market-reviewer.golden.json";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { STANDIN_MARKET_NUMBERS } from "@/lib/agent/__fixtures__/market-numbers-standin";

const loadPortfolioSnapshot = jest.fn();
const theses = [
  { ticker: "AAA", status: "HOLDING", coreBelief: "The company sells a product people keep buying. More.", triggers: [], researchRun: { agentConfig: { name: "Case Analyst" } } },
  { ticker: "CCC", status: "WATCHING", coreBelief: "A strong quarter, and the base held.", triggers: [], researchRun: { agentConfig: { name: "Case Analyst" } } },
];
jest.mock("@/lib/market-data/load-market-numbers", () => ({ loadMarketNumbers: async () => STANDIN_MARKET_NUMBERS }));
// The funds board: a stand-in (expert review 1.14-10).
jest.mock("@/lib/market-data/funds-board", () => ({
  ...jest.requireActual("@/lib/market-data/funds-board"),
  loadFundsBoard: async () => jest.requireActual("@/lib/market-data/__fixtures__/funds-board-standin").STANDIN_FUNDS_BOARD,
}));
jest.mock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: (...a: unknown[]) => loadPortfolioSnapshot(...a) }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    // The write-ups (lib/agent/writeups.ts): the Portfolio Manager's (no look back's yet), the market digest and the evening summary.
    runEvent: jest.requireActual("@/lib/agent/__fixtures__/writeups-standin").writeupEvents(() => [
      { mode: "PORTFOLIO_MANAGER", text: "### Where the money is\nTwo stocks, one bet.", createdAt: new Date("2026-11-10T15:30:00Z") },
      { mode: "MARKET_REVIEWER", text: "### Market overview\n\nStocks rose.", createdAt: new Date("2026-11-11T12:40:00Z") },
      { mode: "PORTFOLIO_DIGEST", text: "The account had a good day.", createdAt: new Date("2026-11-12T01:00:00Z") },
    ]),
    thesis: { findMany: async () => theses },
    position: { findMany: async () => [] },
  },
}));

import { composeAgentRequest, dateLine, openingOf } from "./engine";
import { buildAgentRequest } from "./build";
import type { ContextRun } from "@/lib/agent/context";
import { AGENTS } from "./agents";
import { PORTFOLIO_MANAGER } from "./agents/portfolio-manager";
import { MORNING_RUN } from "./agents/morning-run";
import { portfolioPieceText } from "@/lib/agent/portfolio-block";
import { byParts } from "@/lib/agent/run-requests";
import { PORTFOLIO_DIGEST } from "./agents/portfolio-digest";
import { MARKET_REVIEWER } from "./agents/market-reviewer";
import { isFile, ownFile, providerToolNames } from "./types";

/** The rules as they read since 5.1, then 4.5 (the run summary's lines gone, ./__fixtures__/review-4-5-text.ts). */
const withRules = (t: string) => withOwnersMoveRules(withReview45Rules(withReview51Rules(t)));

const NOW = new Date(GOLDEN.now);
/** A run about the account, the stand-in book: its facts read by their loaders (lib/agent/context/). */
// Its up-front reads are answered by a stand-in get_analysts.
const accountRun = (): ContextRun => ({ subject: { kind: "account", userId: "user_1", accountId: "acct", environment: "LIVE" }, now: NOW, toolset: { get_analysts: { inputSchema: z.object({ analyst: z.string().optional() }), execute: async () => "The analysts" } } as never });

beforeEach(() => {
  loadPortfolioSnapshot.mockReset().mockResolvedValue(STANDIN_SNAPSHOT);
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/** The parts of a text between two markers. */
const between = (text: string, from: string, to?: string) => text.slice(text.indexOf(from), to ? text.indexOf(to) : undefined);

describe("every agent is instructions, context and tools", () => {
  it("each record names its own instruction file once", () => {
    for (const r of AGENTS) {
      expect([r.id, r.instructions.filter((e) => isFile(e) && e === ownFile(r)).length]).toEqual([r.id, 1]);
    }
  });

  it("each record says where its message goes, once: last for every agent but the two Writers, right after the date line for them, none in the chat", () => {
    for (const r of AGENTS) {
      const at = r.context.filter((c) => c === "message").length;
      if (r.conversation) expect([r.id, at]).toEqual([r.id, 0]);
      else if (r.id === "writer" || r.id === "holding_refresh") expect([r.id, r.context.indexOf("message")]).toEqual([r.id, 0]);
      else expect([r.id, at, r.context[r.context.length - 1]]).toEqual([r.id, 1, "message"]);
    }
  });

  it("the date line opens every first message: the date and time in New York, and the account", () => {
    expect(dateLine(NOW, "LIVE")).toBe("Thu, Nov 12, 2026, 10:00 AM ET, the LIVE account.");
    expect(dateLine(new Date("2026-07-01T23:05:00Z"), "PAPER")).toBe("Wed, Jul 1, 2026, 7:05 PM ET, the PAPER account.");
  });

  it("prints the message last, and the run page's opening is the message alone", () => {
    const built = composeAgentRequest(PORTFOLIO_DIGEST, { now: NOW, environment: "PAPER", message: "Write today's." }, { pieces: [{ id: "portfolio_snapshot", text: "### Portfolio snapshot\nS" }], context: { the_book: "## The stock table\nb", waiting_trades: "## Waiting for the owner\nw" } });
    expect(built.message).toBe(`${dateLine(NOW, "PAPER")}\n\n## Market and portfolio\n\n### Portfolio snapshot\nS\n\n## The stock table\nb\n\n## Waiting for the owner\nw\n\nWrite today's.`);
    expect(built.parts.map((p) => `${p.kind}:${p.id}`)).toEqual(["own:portfolio-digest.md", "line:line", "context:portfolio", "context:the_book", "context:waiting_trades", "message:message"]);
    expect(openingOf(built)).toBe("Write today's.");
  });

  it("refuses a run about another subject, a fact outside its subject's bundle, and a fact it wasn't given", async () => {
    await expect(buildAgentRequest(PORTFOLIO_MANAGER, { now: NOW, environment: "LIVE" }, { ...accountRun(), subject: { kind: "analyst", userId: "user_1", accountId: "acct", environment: "LIVE", analystId: "a1" } })).rejects.toThrow(
      "portfolio_manager is about account, and its run is about analyst",
    );
    await expect(buildAgentRequest({ ...PORTFOLIO_MANAGER, context: ["the_stock", "message"] }, { now: NOW, environment: "LIVE" }, accountRun())).rejects.toThrow("reads the_stock, outside account's bundle");
    expect(() => composeAgentRequest(MORNING_RUN, { now: NOW, environment: "PAPER" }, { pieces: [], context: {}, calls: answered(MORNING_RUN, { analystId: "a1" }, { get_analysts: "x" }) })).toThrow("reads the_book but it wasn't read");
  });
});

describe("the Portfolio Manager", () => {
  it("is its old request with only the documented moves: its context into the first message, Watching to the book, the day to the date line", async () => {
    const built = await buildAgentRequest(PORTFOLIO_MANAGER, { now: NOW, environment: "LIVE" }, accountRun());
    const old = GOLDEN.system;
    const role = old.slice(0, old.indexOf("\n\n"));
    const houseAndWrite = between(old, "The principal's words", "\n\n## Market and portfolio");
    // Expert review 2.3: the market line's new wording and its two new lines (./__fixtures__/review-2-3-text.ts).
    // Expert review 2.5-8: a waiting trade in the stock row's words (./__fixtures__/review-2-5-text.ts).
    // Expert review 5.8: the market line says what it measures (./__fixtures__/review-5-8-text.ts).
    // ER-150: the market numbers name no stock's report (it is on the stock's line).
    const market = withoutReportsLine(withWaitingFirstSentence(withSectorNames(withReview58(withReview25(withGroupStrength(withReview23(between(old, "## Market and portfolio", "\n\n## Your job"))))))));
    const job = old.slice(old.indexOf("## Your job"));
    // Its own text now names where the holdings and watches are (the one sentence that moved with them).
    const ownJob = job.replace(
      "The Portfolio snapshot above lists every stock we own and the Watching block every stock we watch.",
      "The Portfolio snapshot and the stock table in your first message list every stock we own and every stock we watch.",
    )
      // It reads the table the way it is laid out.
      .replace(
        "Go through all of them, the quiet ones as much as the ones that moved. For each ask one question:",
        "Read the stocks in a situation first, then the top and the bottom of the table by the day's move. For each stock you weigh, ask one question:",
      )
      // The row carries no earnings field.
      .replace("Wall Street's view, the latest earnings, the chart numbers", "Wall Street's view, the chart numbers")
      // It has web search and filings.
      .replace(
        "Use get_stock_data only on a stock you are about to trade. You have no web search: if a stock's thesis looks out of date, send it to research.",
        "On a stock you are weighing a trade on, or one whose news the digest doesn't cover, check its news and filings yourself. Use get_stock_data only on a stock you are about to trade.",
      )
      // It may start a watch on a stock nobody covers.
      .replace(
        "\n\n## Rules",
        "\n\nYou may also start a watch on a stock no analyst holds or watches. When you judge one a really good opportunity, or the account lacks its sector or its kind of stock, look it up, then send it to research for the analyst it fits and say why in the brief; the Writer may still pass on it. One new stock a run: the rest of what is missing goes under What the account needs.\n\n## Rules",
      );
    // Expert review 0.2: the watches that lead a turn up are read next (./__fixtures__/review-0-2-text.ts); 0.4: no clearing the book on a flush (./__fixtures__/review-0-4-text.ts).
    // Expert review 1.10-3: how invested it would be, and the gap (./__fixtures__/review-1-10-text.ts).
    // Expert review 5.7: its whole job section (./__fixtures__/review-5-7-text.ts).
    // Expert review F1's second read (Dec 6): its facts are the sectors and the industry funds against the S&P (F1-12, ./__fixtures__/review-f1-rules-text.ts);
    // the rules it imports were rewritten whole (How you write, Reading a stock), so they are their file's.
    // Dec 9 (#1393): a playbook switch is the analyst's run that sees the stock (./__fixtures__/fits-now-text.ts).
    // Dec 10 (TOOLS.md PR 7): the stocks it weighs read in full in one call; the screen and the look back's write-up where its job uses them (./__fixtures__/tools-pr7-text.ts).
    // Dec 10 (ER-127): no cap on the watched stocks it reads (./__fixtures__/no-watch-cap-text.ts).
    const oldText = withFitsNowManager(withReview114Manager(withQueueNotes(withManagerWithdraw(withApprovalSwitchManager(withReview57Manager(withWhoMovesManager(withReview110Manager(withRules(withThesisFields(`${role}\n\n${withSizingManager(withStyleManager(withReview04(withReview02(withNewToolNames(ownJob)))))}\n\n${houseAndWrite}`))))))))));
    const rulesAt = oldText.indexOf("What the owner decides is final");
    expect(rulesAt).toBeGreaterThan(0);
    // Dec 11 (ER-150, PR 1): a stock is read in full through get_stocks.
    const withGetStocks = (t: string) =>
      t
        .replace("Use get_stock_data only on a stock you are about to trade.", "Read a stock in full (get_stocks) only when you are about to trade it.")
        // The screen is get_stocks now (ER-150 final review, item 10).
        .replace("The screen, by industry, finds the strongest stocks in a group we don't cover.", "`get_stocks`, filtered by industry, finds the strongest stocks in a group we don't cover.");
    // The write-up about 3,000 characters, a line per item, and one ranking (the leaders in it).
    const withWriteupLength = (t: string) =>
      t.replace(
        "When you are done, reply with the write-up and call no tool. It is saved as you write it, and your next run and the Friday look back read it. Under these \"### \" headings, in this order:\n- **The queue**: every trade waiting for the owner, in the order you would approve them, each approve or not with a clause of why. \"Nothing waiting\" when nothing is.\n- **Where the money is**: the sectors and industries the money is in and their shares, from the portfolio snapshot; then, in your own words, which stocks in different sectors you think will rise and fall together, and why (CEG and GEV ride the same power demand as the chips); then how much of the account you would have in stocks in this market, and the most you would keep in one sector, each with why. Stocks that grew past what they were meant to be are trimmed.\n- **The stocks acting best**: each leader we watch and why we don't own it; then the holdings acting worst, and what holds each one.\n- **The ranking**: what you'd most want to own today down to what you'd least, holdings and the best of the watches together, a clause of why for each.\n- **What I did**: each proposal, withdrawal, note and research request from this run, and why. \"Nothing\" when nothing.",
        "When you are done, reply with the write-up and call no tool. It is saved as you write it: the owner reads it on the home page, and your next run and the Friday look back read it. About 3,000 characters in all: a line per item, never a paragraph where a line will do. The full argument for a trade is your note on its stock, not the write-up. Under these \"### \" headings, in this order:\n- **The queue**: every trade waiting for the owner, in the order you would approve them, a line each: approve or not, with a clause of why. \"Nothing waiting\" when nothing is.\n- **Where the money is**: the sectors and industries the money is in and their shares, from the portfolio snapshot; then, in your own words, which stocks in different sectors you think will rise and fall together, and why (CEG and GEV ride the same power demand as the chips); then how much of the account you would have in stocks in this market, and the most you would keep in one sector, each with why. Stocks that grew past what they were meant to be are trimmed.\n- **The ranking**: what you'd most want to own today down to what you'd least, holdings and the best of the watches together, a clause of why for each. A leader we only watch says why we don't own it; a holding acting worst says what holds it.\n- **What I did**: each proposal, withdrawal, note and research request from this run, a line each with a clause of why. \"Nothing\" when nothing.",
      );
    // ER-150: the board's sentence says where a stock's industry is. Dec 11 (ER-150, PR 5): each fact once; its text says where the holdings and the waiting trades are (./__fixtures__/er-150-once-text.ts).
    // Dec 14 (ER-172): a read by name is a row, so the stocks it weighs are read together, not in full.
    const withRowByName = (t: string) => t.replace("Then read the stocks you are weighing in full, together in one call:", "Then read the stocks you are weighing, together in one call:");
    expect(built.instructions).toBe(`${withRowByName(withWriteupLength(withOnceManager(withEr150MarketManager(withGetStocks(withAnalystsTableManager(withNoWatchCapManager(withToolsPr7Manager(withThreeNewStocks(withF1ManagerOwn(oldText.slice(0, rulesAt)))))))))))}${instructionText("rules.md")}\n${instructionText("reading-stocks.md")}`);
    // The stock table takes the book's place; this fixture's database has no stocks to read (its text is pinned in stock-table.test.ts and run.wire.test.ts).
    const theBook = "## The stock table\nThe stocks couldn't be read this run.";
    const marketWithoutWatching = withOneSnapshot(market.slice(0, market.indexOf("\n\n### Watching")));
    // Expert review 1.14-10: the funds board (a stand-in, lib/market-data/__fixtures__/funds-board-standin.ts); ER-150: the industry funds, after the market numbers under the market's heading.
    const at = marketWithoutWatching.indexOf("\n\n### Market digest");
    const marketWithBoard = `${marketWithoutWatching.slice(0, at)}\n\n${fundsBoardText(STANDIN_FUNDS_BOARD)}${marketWithoutWatching.slice(at)}`;
    // ER-150, PR 5: the trades waiting for the owner, after the stock table; this fixture's database has no orders to read.
    const waiting = "## Waiting for the owner\nThe waiting trades couldn't be read this run.";
    expect(built.message).toBe(`${dateLine(NOW, "LIVE")}\n\n${marketWithBoard}\n\n${theBook}\n\n${waiting}\n\n${GOLDEN.message.replace("Thu, Nov 12, the LIVE account.\n\n", "").replace("## Your last write-up", "## Portfolio Manager's write-up")}\n\n## Look back's write-up\nNone written yet.`);
  });

  it("asks for the Market and portfolio reads without the 8 PM digest, because its record doesn't list it", async () => {
    const built = await buildAgentRequest(PORTFOLIO_MANAGER, { now: NOW, environment: "LIVE" }, accountRun());
    expect(built.message).not.toContain("### Portfolio digest");
    expect(built.parts.map((p) => p.id)).not.toContain("portfolio_digest");
  });

  it("names every part, in order, and the parts add up to what is sent", async () => {
    const built = await buildAgentRequest(PORTFOLIO_MANAGER, { now: NOW, environment: "LIVE" }, accountRun());
    expect(built.parts.map((p) => `${p.where}:${p.title}`)).toEqual([
      "instructions:Its instructions (portfolio-manager.md)",
      "message:The date and account",
      "message:Market numbers",
      "message:Industries against the S&P",
      "message:Market digest",
      "message:The portfolio",
      "message:Our stocks",
      "message:Waiting for the owner",
      "message:The Portfolio Manager's last write-up",
      "message:The look back's last write-up",
    ]);
    const cut = (where: "instructions" | "message", text: string) => byParts(built.parts.filter((p) => p.where === where), text)!;
    const rows = [...cut("instructions", built.instructions).parts, ...cut("message", built.message).parts];
    // A row per write-up it reads, its own and the look back's.
    expect(rows.map((r) => r.group)).toEqual(["Instructions", "Context", "Context", "Context", "Context", "Context", "Context", "Context", "Context", "Context"]);
    // Its one document, the rules it imports marked where they start.
    expect(rows[0].sections.map((s) => s.label)).toEqual(["portfolio-manager.md", "@rules.md", "portfolio-manager.md", "@reading-stocks.md"]);
    expect(built.message.match(/^## Market and portfolio$/gm)).toHaveLength(1);
  });

  it("has the tools its old run listed, in the same order, with web search and filings after its reads (the screen is get_stocks, ER-150)", () => {
    expect(PORTFOLIO_MANAGER.tools).toEqual(["get_theses", "get_stocks", "get_writeups", "web_search", "get_sec_filings", "write_note", "place_trade", "add", "sell", "withdraw_trade", "dispatch_thesis_research", "propose_move"]);
  });

  it("a Market and portfolio read that can't be read prints its one line under the heading, as before", async () => {
    const built = composeAgentRequest(PORTFOLIO_MANAGER, { now: NOW, environment: "LIVE" }, {
      pieces: [{ id: "unreadable", text: "The portfolio snapshot and the digest couldn't be read for this request." }],
      calls: answered(PORTFOLIO_MANAGER, { environment: "LIVE" }, { get_analysts: "The analysts" }),
      context: { the_book: "## The stock table\nb", waiting_trades: "## Waiting for the owner\nw", industries: null, manager_writeup: "## Portfolio Manager's write-up\nw", look_back_writeup: "## Look back's write-up\nw" },
    });
    expect(built.message).toContain("\n\n## Market and portfolio\n\nThe portfolio snapshot and the digest couldn't be read for this request.\n\n## The stock table\n");
  });
});

describe("the portfolio digest", () => {
  it("is its old request with only the documented moves: the date line, the snapshot under its heading, and its text's corrections", async () => {
    const built = await buildAgentRequest(PORTFOLIO_DIGEST, { now: NOW, environment: "PAPER" }, { ...accountRun(), given: { snapshot: STANDIN_SNAPSHOT } });
    expect(portfolioPieceText(STANDIN_SNAPSHOT)).toBe(`### Portfolio snapshot\n${withOneSnapshot(withWaitingFirstSentence(withSectorNames(withReview25(DIGEST_GOLDEN.message))))}`);
    const ownText = DIGEST_GOLDEN.system
      // It may search the web.
      .replace(
        "Never invent a number, a reason or a stock.\n\nWrite 3 to 5 short paragraphs",
        "Never invent a number, a reason or a stock.\n\nYou can search the web: when a holding's number moved that day and nothing you were given says why, look up what happened to it and say so in a few words.\n\nWrite 3 to 5 short paragraphs",
      )
      // It reports each proposal's reason and gives no view of its own.
      .replace(
        "For each: what it would do, then your own view, in plain words: would you approve it or not, and why, from what the snapshot shows (the stock's move, how long it has been proposed, its reason). Don't just repeat the reason.",
        "For each: what it would do, and the reason it was proposed, as the snapshot gives it. Add no view of your own on whether to approve it.",
      );
    // ER-150, PR 5: it reads the holdings in the stock table and the waiting trades in their lines (./__fixtures__/er-150-once-text.ts).
    // About 1,200 characters, and a waiting proposal's reason left to its card.
    const withDigestLength = (t: string) =>
      t
        .replace("Write 3 to 5 short paragraphs of plain prose, with no headings and no lists:", "Write 3 to 5 short paragraphs of plain prose, about 1,200 characters in all, with no headings and no lists:")
        .replace(
          "none left out. For each: what it would do, and the reason it was proposed, as its line gives it. Add no view of your own on whether to approve it.",
          "none left out, a short sentence each: what it would do. Its reason is on the proposal, where the owner answers it: don't repeat it, and add no view of your own on whether to approve it.",
        );
    expect(built.instructions).toBe(withDigestLength(withOnceDigest(ownText)));
    // It is sent nothing of the Portfolio Manager's write-up: the owner reads that on the home page.
    expect(built.message).toBe(
      `${dateLine(NOW, "PAPER")}\n\n## Market and portfolio\n\n### Portfolio snapshot\n${withOneSnapshot(withWaitingFirstSentence(withSectorNames(withReview25(DIGEST_GOLDEN.message))))}` +
        "\n\n## The stock table\nThe stocks couldn't be read this run.\n\n## Waiting for the owner\nThe waiting trades couldn't be read this run.",
    );
    expect(built.tools).toEqual(["web_search"]);
  });
});

describe("the Market Reviewer", () => {
  it("is sent its old instructions; its context is the market numbers, the portfolio, the stock table, its notes and its last digest whole; it opens a stock with get_theses (ER-138)", async () => {
    const built = composeAgentRequest(MARKET_REVIEWER, { now: NOW, environment: "LIVE" }, {
      pieces: [
        { id: "market_numbers", text: "### Market numbers (as of 9:30 AM ET)\nn" },
        { id: "portfolio_snapshot", text: "### Portfolio snapshot\ns" },
      ],
      context: {
        the_book: "## The stock table\nc",
        this_week: null,
        headlines: "## Headlines on our stocks since the last close\nh",
        industries: "### Industries against the S&P\ni",
        reviewer_notes: "## Your notes in the last 5 days\n- none",
        reviewer_writeup: "## Market Reviewer's write-up\nWritten Wed, Nov 11:\n\nd",
      },
    });
    // Expert review F1-37: it opens with its job, loses the frame, and reads how a note is written (./__fixtures__/review-f1-rules-text.ts).
    // Expert review F3: a move out of the ordinary is a note, and so is a broker's rating change (./__fixtures__/review-f3-reviewer-text.ts); a move before the open too (g-reviewer-premarket); its headlines read first, a broker's view on a case's line noted (ER-108).
    expect(built.instructions).toBe(`${withEr187Releases(withOnceReviewer(withEr150MarketReviewer(withReviewerStockTable(withReviewerHeadlines(withReviewerPremarket(withF3ReviewerRatings(withF3ReviewerMoves(withF1ReviewerOwn(withMarketNote(withThesisFields(REVIEWER_GOLDEN.system)))))))))))}\n\n${instructionText("reading-stocks.md")}\n\n${instructionText("how-you-write.md")}`);
    expect(built.parts.map((p) => p.title)).toEqual(["Its instructions (market-reviewer.md)", "The date and account", "Market numbers", "Industries against the S&P", "The portfolio", "Our stocks", "Headlines on our stocks", "The Market Reviewer's notes", "The Market Reviewer's last write-up"]);
    expect(built.message.startsWith(`${dateLine(NOW, "LIVE")}\n\n## Market and portfolio\n\n### Market numbers (as of`)).toBe(true);
    // ER-150: the industry funds sit right after the market numbers, under the one heading.
    expect(built.message).toContain("\n\n### Industries against the S&P\ni\n\n### Portfolio snapshot\ns\n\n## The stock table\n");
    // Its last digest whole, links and all: it carries the dates ahead over.
    expect(built.message.endsWith("\n\n## The stock table\nc\n\n## Headlines on our stocks since the last close\nh\n\n## Your notes in the last 5 days\n- none\n\n## Market Reviewer's write-up\nWritten Wed, Nov 11:\n\nd")).toBe(true);
    expect(MARKET_REVIEWER.tools).toEqual(["get_theses", "web_search"]);
    expect(built.tools).toEqual(["get_theses", "web_search"]);
    expect(providerToolNames(MARKET_REVIEWER)).toEqual(["OpenAI's web search"]);
  });
});

describe("the Context panel's rows", () => {
  it("a request that doesn't add up to its parts is shown whole", () => {
    expect(byParts([{ id: "own", title: "Its own text", kind: "own", where: "instructions", source: "x", chars: 5 }], "Hello world")).toBeNull();
  });

  it("what follows a message's parts, after a blank line, is the person's words", () => {
    const cut = byParts([{ id: "line", title: "The date and account", kind: "line", where: "newest", source: "x", chars: 5 }], "[3pm]\n\nWhy hold it?");
    expect(cut?.parts.map((p) => [p.name, p.group])).toEqual([["The date and account", "Context"]]);
    expect(cut?.after).toBe("Why hold it?");
  });
});
