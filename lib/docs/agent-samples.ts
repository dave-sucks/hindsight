/**
 * Each agent's request on one sample day, built by the agent engine from its
 * record, for the Framework page and the agent docs (lib/docs/framework.ts).
 * Server-only.
 *
 * Each agent is built on the case its engine test builds it on
 * (lib/agent/engine/__fixtures__/*-cases.ts), through the code its run calls.
 * Every agent gets the same Market and portfolio reads: the stand-in book's
 * market numbers and snapshot (lib/agent/__fixtures__), written by the code
 * that writes them on a run, and a line of each digest, which agents write;
 * and the same book.
 * A record with no sample here is still drawn from its record, unsized.
 */

import { proposalsText } from "@/lib/agent/proposal-line";
import { bookReadText, stockTableText } from "@/lib/agent/context/the-book";
import { STANDIN_MARKET_NUMBERS } from "@/lib/agent/__fixtures__/market-numbers-standin";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { answered } from "@/lib/agent/engine/calls";
import { CHAT_CASES } from "@/lib/agent/engine/__fixtures__/chat-cases";
import { MORNING_CASES, asRunInput } from "@/lib/agent/engine/__fixtures__/morning-run-cases";
import { TRIGGER_CASES, TRIGGER_KICKOFF } from "@/lib/agent/engine/__fixtures__/trigger-run-cases";
import { WRITER_CASES, WRITER_MESSAGE } from "@/lib/agent/engine/__fixtures__/writer-cases";
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import type { AgentId, AgentRecord, BuiltNewest, BuiltRequest } from "@/lib/agent/engine/types";
import { portfolioPieceText, type PortfolioPiece } from "@/lib/agent/portfolio-block";
import { writerRequest } from "@/lib/agent/run-thesis-writer";
import { dailyRunRequest } from "@/lib/agent/system-prompt";
import { analystsText, chatNewest, chatRequest } from "@/lib/agent/system-prompts/chat";
import { stockRowText, triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";
import { afterBuyMessage } from "@/lib/proposals/after-buy";
import { stockDataText } from "@/lib/agent/context/stock-data";
import { isTheFloorTemplate, playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { analystPlaybooksText, thePlaybookText } from "@/lib/agent/context/playbooks";
import { marketNumbersText } from "@/lib/market-data/market-numbers";
import { analystBrief } from "@/lib/agent/analyst-brief";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { thisWeekText } from "@/lib/agent/context/this-week";
import { headlinesText } from "@/lib/agent/tools/get-news";
import { fundsBoardText } from "@/lib/market-data/funds-board";
import { STANDIN_FUNDS_BOARD } from "@/lib/market-data/__fixtures__/funds-board-standin";
import { priorSessionCloseAt } from "@/lib/market-hours";

/** The case's analyst as the account's runs read it: its line (lib/agent/analyst-brief.ts). */
const CASE_ANALYST_LINE = {
  id: "case_analyst",
  name: "Case Analyst",
  enabled: true,
  tradingEnvironment: "PAPER",
  description: "Buys the leaders of a theme as they break out, long only.",
  tradeSize: 5000,
  maxPositionTotal: 10000,
  setupIds: ["BASE_BREAKOUT", "MA_PULLBACK"],
  room: { open: 2, max: 4, held: [] },
};


/** The sample day: the stand-in book's morning, Thu Nov 12, 8 AM ET. */
export const SAMPLE_NOW = new Date("2026-11-12T13:00:00Z");

/** The Market and portfolio reads, under the headings lib/agent/portfolio-block.ts prints. A record gets the ones it lists. */
const PIECES: PortfolioPiece[] = [
  { id: "market_numbers", text: `### Market numbers (as of Thu, Nov 12, 10:00 AM ET)\n${marketNumbersText(STANDIN_MARKET_NUMBERS)}` },
  { id: "market_digest", text: "### Market digest (written Thu, Nov 12, 7:31 AM ET)\n#### Market overview\nStocks slipped." },
  { id: "portfolio_snapshot", text: portfolioPieceText(STANDIN_SNAPSHOT) },
  { id: "portfolio_digest", text: "### Portfolio digest (written Wed, Nov 11, 8:00 PM ET)\nA quiet day." },
];

/** The stand-in stock table: the stand-in book's two holdings and a watch, as the Portfolio Manager and the Market Reviewer are given them. */
const TABLE = {
  asOf: "2026-11-11T21:00:00.000Z",
  rows: [
    { ticker: "AAA", status: "held", analyst: "Case Analyst", situations: ["Possible sell · below $101"], playbook: "MA_PULLBACK", price: 98.4, dayPct: -3.1, volume: 1.4, move5dPct: -6.2, vsSpy1M: -7.5, vsSpy3M: -11.2, vs50dPct: -8.1, offHighPct: -19.4, position: "60 sh at $108.01 → $98.40 (-8.9%), worth $5,904 (-$577, -$189 on the day), 6.1% of the account; bought Oct 8, 34 days ago; high since we bought $114.69, now 14.2% under it", since: { from: "bought", on: "2026-10-08T14:31:00.000Z", price: 108.01, pct: -8.9, days: 34, spPct: 1.2 }, triggers: ["Sell if below $101 on the close (met now, the price 2.6% under it)"], outlook: "BULLISH", conviction: "MEDIUM", nextReport: null, reportDays: null, waiting: null },
    { ticker: "BBB", status: "held", analyst: "Case Analyst", situations: [], playbook: "COMPOUNDER_ACCUMULATION", price: 51.2, dayPct: 0.6, volume: 0.9, move5dPct: 1.8, vsSpy1M: 3.1, vsSpy3M: 6.4, vs50dPct: 2.7, offHighPct: -4.0, position: "90 sh at $48.17 → $51.20 (+6.3%), worth $4,608 (+$273, +$27 on the day), 4.8% of the account; bought Sep 11, 61 days ago; high since we bought $53.33, now 4.0% under it", since: { from: "bought", on: "2026-09-11T13:45:00.000Z", price: 48.17, pct: 6.3, days: 61, spPct: 3.0 }, triggers: ["Sell if below $46.50 on the close (9.2% under the price)"], outlook: "BULLISH", conviction: "HIGH", nextReport: "2026-11-19", reportDays: 8, waiting: null },
    { ticker: "CCC", status: "watch", analyst: "Case Analyst", situations: [], playbook: "PEAD", price: 118.9, dayPct: 1.2, volume: 1.1, move5dPct: 2.9, vsSpy1M: 5.0, vsSpy3M: 9.8, vs50dPct: 4.3, offHighPct: -2.2, since: { from: "watch", on: "2026-10-21T15:00:00.000Z", price: 110.5, pct: 7.6, days: 21, spPct: 1.1 }, triggers: ["Buy if above $120 (0.9% above the price)"], outlook: "BULLISH", conviction: "MEDIUM", nextReport: null, reportDays: null, waiting: null },
  ],
} as Parameters<typeof stockTableText>[0] & object;
const STOCKS = stockTableText(TABLE);

/** The same stocks as an analyst's get_theses read hands them to the model: the analyst's own stocks (the_book on an analyst's run, and on the chat pinned to one). */
const OUR_STOCKS = bookReadText({ summary: "3 stocks: 2 held, 1 watched.", data: { stocks: TABLE } });

export interface AgentSample {
  /** The case it is built on, in a few words. */
  from: string;
  build: (record: AgentRecord) => { request: BuiltRequest; newest?: BuiltNewest };
}

const triggerArgs = (c: object) => ({ ...(c as never as Parameters<typeof triggerRunRequest>[0]), portfolioPieces: PIECES });
const writerOpts = (c: object) => ({ ...(c as never as Parameters<typeof writerRequest>[0]), portfolioPieces: PIECES });

/** The stand-in book's trades waiting for the owner, as waiting_trades writes them (lib/agent/context/waiting-trades.ts): the line get_trades gives, with its reason. */
const WAITING = `## Waiting for the owner\n${proposalsText(
  {
    status: "AWAITING_APPROVAL",
    more: 0,
    proposals: [
      {
        id: "ord_bbb", symbol: "BBB", intent: "CLOSE", side: "SELL", direction: "LONG", quantity: 50, analyst: "Analyst Two", analystId: "a2", moveTo: null,
        status: "AWAITING_APPROVAL", proposed: true, createdAt: "2026-11-11T14:40:00.000Z", proposedAt: "2026-11-11T14:40:00.000Z", answeredAt: null,
        proposedPrice: 305, closeBefore: { date: "2026-11-10", close: 310 }, now: { price: 300, close: "2026-11-11" }, spSince: 0.004,
        rationale: "BBB closed under your sell line again, and I proposed selling all 50 shares.", rejectionMessage: null, withdrawnReason: null,
        filledPrice: null, filledAt: null, expiresAt: "2026-11-16T21:00:00.000Z", avgCost: 400,
      },
    ],
  },
  "full",
)}`;

export const AGENT_SAMPLES: Partial<Record<AgentId, AgentSample>> = {
  portfolio_manager: {
    from: "the stand-in book, with its last write-up and the look back's",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        pieces: PIECES,
        context: {
          the_analyst: analystsText([CASE_ANALYST_LINE]),
          industries: fundsBoardText(STANDIN_FUNDS_BOARD),
          the_book: STOCKS,
          waiting_trades: WAITING,
          manager_writeup: "## Portfolio Manager's write-up\nWritten Tue, Nov 10:\n\n### Where the money is\nTwo stocks, one industry.",
          look_back_writeup: "## Look back's write-up\nWritten Fri, Nov 6:\n\n### What the week showed\nCCC ran 12% from its buy line with no buy.",
        },
      }),
    }),
  },
  look_back: {
    from: "the stand-in book, with its last write-up, the Portfolio Manager's and the hunters' picks",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        pieces: PIECES,
        context: {
          the_analyst: analystsText([CASE_ANALYST_LINE]),
          the_book: STOCKS,
          industries: fundsBoardText(STANDIN_FUNDS_BOARD),
          manager_writeup: "## Portfolio Manager's write-up\nWritten Tue, Nov 10:\n\n### The ranking\nBBB first, AAA last.",
          look_back_writeup: "## Look back's write-up\nWritten Fri, Nov 6:\n\n### What the week showed\nCCC ran 12% from its buy line with no buy.",
          discovery_picks:
            "## The hunters' picks\n\nEach pick is bought at the first open after it and held 5, 20 and 60 trading days, against the S&P held the same days. Each hunter's line is over all its picks; below it, its picks of the last 7 days and those whose grade came due in them.\n\n### Earnings winners: 4 picks against the S&P · 5 days: 2 of 3 beat it, +1.8% on average · 20 days: 1 of 1 beat it, +4.0% on average · 60 days: none graded yet\n- CCC for Case Analyst, picked Nov 9, sent to research: 5 days +2.4% vs the S&P (stock +3.1%, S&P +0.7%, to Nov 13) · 20 days due Dec 7 · 60 days due Feb 4",
        },
      }),
    }),
  },
  market_reviewer: {
    from: "the stand-in book, its two holdings and a watch",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        pieces: PIECES,
        // What its calls read: the headlines on the book since the last close, then its filings and reports (each in the tool's own words).
        calls: answered(record, {}, { get_news: headlinesText(new Map([["AAA", [{ title: "AAA cuts its full-year outlook", source: "Wire", at: new Date("2026-11-12T11:30:00Z") }]], ["BBB", []], ["CCC", []]]), priorSessionCloseAt(SAMPLE_NOW)), get_sec_filings: [thisWeekText({ justReported: [] }, { recent: [{ ticker: "CCC", date: "2026-11-11", summary: "8-K: entry into a material agreement", tier: "material", url: "https://www.sec.gov/" }] })!, "No 2.02 reports in the last 5 days."] }),
        context: {
          the_book: STOCKS,
          industries: fundsBoardText(STANDIN_FUNDS_BOARD),
          reviewer_notes: "## Your notes in the last 5 days\n- none",
          reviewer_writeup: "## Market Reviewer's write-up\nWritten Wed, Nov 11:\n\n### Market overview\nStocks slipped on rates.",
        },
      }),
    }),
  },
  portfolio_digest: {
    from: "the stand-in book's day, one the Portfolio Manager ran on",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        pieces: PIECES,
        context: { the_book: STOCKS, waiting_trades: WAITING },
      }),
    }),
  },
  writer: {
    from: "a refresh of a watched stock, sent from a chat",
    build: () => ({ request: writerRequest(writerOpts(WRITER_CASES.refresh_watch), WRITER_MESSAGE, SAMPLE_NOW) }),
  },
  holding_refresh: {
    from: "a refresh of a stock we hold",
    build: () => ({ request: writerRequest(writerOpts(WRITER_CASES.refresh_held), WRITER_MESSAGE, SAMPLE_NOW) }),
  },
  trigger_run: {
    from: "a buy trigger firing on a watched stock",
    build: () => {
      const c = TRIGGER_CASES.buy_on_watch;
      // The watch's playbook, each of its watch lines marked on the stock or not (expert review 2.5-1).
      const playbooks = thePlaybookText({ ticker: c.stock.ticker, held: false, triggers: [c.trigger] }, getSetup("BASE_BREAKOUT")!, (id) => playbookTemplates(null, id));
      const analystPlaybooks = analystPlaybooksText([getSetup("BASE_BREAKOUT")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id), null, "BASE_BREAKOUT");
      return { request: triggerRunRequest({ ...triggerArgs(c), playbooks, analystPlaybooks }, { more: "" }, SAMPLE_NOW) };
    },
  },
  post_trade_writeup: {
    from: "an Auto sale on a holding",
    build: () => ({ request: triggerRunRequest(triggerArgs(TRIGGER_CASES.auto_sale), { more: TRIGGER_KICKOFF.coFiredSuffix }, SAMPLE_NOW) }),
  },
  after_buy: {
    from: "a buy approved and filled on a stock on the base-breakout playbook",
    build: (record) => {
      const held = TRIGGER_CASES.auto_sale.stock;
      const fill = { orderId: "o", ticker: held.ticker, thesisId: "t", analystId: "a", userId: "u", accountId: "a", environment: "PAPER" as const, added: false, fillPrice: 101.2, shares: 40, floor: { sentence: "Sell if below $94.80", reason: "Under the base's low.", price: 94.8 }, atr: 2.9, direction: "LONG" as const, trigger: null, note: "Orders are back above plan and the stock cleared its base on volume; buying 40 shares here.", holding: null };
      return {
        request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: afterBuyMessage(fill) }, {
          pieces: PIECES,
          context: {
            the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
            the_stock: stockRowText(held),
            stock_data: stockDataText(WRITER_MESSAGE.dataBlock),
            // The holding's playbook, the floor that came with the buy on the stock (expert review 2.5-1).
            the_playbook: thePlaybookText({ ticker: held.ticker, held: true, triggers: [] }, getSetup("BASE_BREAKOUT")!, (id) => playbookTemplates(null, id), (t) => (isTheFloorTemplate(t) ? fill.floor.sentence : null)),
            // The analyst's playbooks in full, the stock's own named, to file the holding under the one the buy was (g-csco-wrong-playbook).
            playbooks: analystPlaybooksText([getSetup("BASE_BREAKOUT")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id), null, "BASE_BREAKOUT"),
          },
        }),
      };
    },
  },
  morning_run: {
    from: "a full morning: reports, a filing, a possible buy",
    build: () => {
      const c = MORNING_CASES.full;
      return { request: dailyRunRequest(c.analyst as never, { ...asRunInput(c.runInput), portfolioPieces: PIECES }, SAMPLE_NOW) };
    },
  },
  chat: {
    from: "a chat pinned to an analyst, and your next message",
    build: () => ({ request: chatRequest(CHAT_CASES.pinned as never), newest: chatNewest(SAMPLE_NOW, PIECES, "PAPER", { book: OUR_STOCKS }) }),
  },
  discovery_earnings_winners: {
    from: "the morning case's analyst and the stand-in book, with the post-earnings drift playbook, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        context: {
          the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
          // The sample counts no room: its runs' first message carries it when one is counted.
          analyst_room: null,
          the_book_lines: OUR_STOCKS,
          playbooks: analystPlaybooksText([getSetup("PEAD")!], (id) => playbookTemplates(null, id), null),
        },
      }),
    }),
  },
  discovery_second_look: {
    from: "the morning case's analyst and the stand-in book, with the post-earnings drift and pullback playbooks, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        context: {
          the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
          // The sample counts no room: its runs' first message carries it when one is counted.
          analyst_room: null,
          the_book_lines: OUR_STOCKS,
          playbooks: analystPlaybooksText([getSetup("PEAD")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id), null),
        },
      }),
    }),
  },
  discovery_leaders: {
    from: "the morning case's analyst and the stand-in book, with the base breakout, momentum flag and pullback playbooks, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        context: {
          the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
          // The sample counts no room: its runs' first message carries it when one is counted.
          analyst_room: null,
          the_book_lines: OUR_STOCKS,
          playbooks: analystPlaybooksText([getSetup("BASE_BREAKOUT")!, getSetup("MOMENTUM_FLAG")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id), null),
        },
      }),
    }),
  },
  discovery_fda_dates: {
    from: "the morning case's analyst and the stand-in book, with the pre-catalyst run-up playbook in its one text, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        context: {
          the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
          // The sample counts no room: its runs' first message carries it when one is counted.
          analyst_room: null,
          the_book_lines: OUR_STOCKS,
          playbooks: analystPlaybooksText([getSetup("PRE_CATALYST")!], (id) => playbookTemplates(null, id), null),
        },
      }),
    }),
  },
  discovery_quality_bench: {
    from: "the morning case's analyst and the stand-in book, with the compounder playbook in its one text, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        context: {
          the_analyst: analystBrief(MORNING_CASES.full.analyst as never),
          // The sample counts no room: its runs' first message carries it when one is counted.
          analyst_room: null,
          the_book_lines: OUR_STOCKS,
          playbooks: analystPlaybooksText([getSetup("COMPOUNDER_ACCUMULATION")!], (id) => playbookTemplates(null, id), null),
        },
      }),
    }),
  },
};
