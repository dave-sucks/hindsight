/**
 * Each agent's request on one sample day, built by the agent engine from its
 * record, for the Framework page and the agent docs (lib/docs/framework.ts).
 * Server-only.
 *
 * Each agent is built on the case its engine test builds it on
 * (lib/agent/engine/__fixtures__/*-cases.ts), through the code its run calls.
 * Every agent gets the same Market and portfolio reads and the same replies
 * to its up-front calls: the stand-in book's market numbers, industry funds
 * and snapshot (lib/agent/__fixtures__), written by the code that writes
 * them on a run, and a line of each write-up, which agents write; and the
 * same book.
 * A record with no sample here is still drawn from its record, unsized.
 */

import { recordedReadText } from "@/lib/agent/theses-text";
import type { StockTable } from "@/lib/agent/stock-table";
import { CHAT } from "@/lib/agent/engine/agents/chat";
import { STANDIN_MARKET_NUMBERS } from "@/lib/agent/__fixtures__/market-numbers-standin";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { CHAT_CASES } from "@/lib/agent/engine/__fixtures__/chat-cases";
import { MORNING_CASES, asRunInput } from "@/lib/agent/engine/__fixtures__/morning-run-cases";
import { TRIGGER_CASES, TRIGGER_KICKOFF } from "@/lib/agent/engine/__fixtures__/trigger-run-cases";
import { WRITER_CASES, WRITER_MESSAGE } from "@/lib/agent/engine/__fixtures__/writer-cases";
import { answered } from "@/lib/agent/engine/calls";
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import type { AgentId, AgentRecord, BuiltNewest, BuiltRequest } from "@/lib/agent/engine/types";
import { portfolioPieceText, type PortfolioPiece } from "@/lib/agent/portfolio-block";
import { writerRequest } from "@/lib/agent/run-thesis-writer";
import { dailyRunRequest } from "@/lib/agent/system-prompt";
import { chatNewest, chatRequest } from "@/lib/agent/system-prompts/chat";
import { triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";
import { afterBuyMessage } from "@/lib/proposals/after-buy";
import { playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { namedPlaybooksText, playbooksText } from "@/lib/agent/knowledge/playbooks";
import { marketNumbersText } from "@/lib/market-data/market-numbers";
import { analystBrief, analystsTable } from "@/lib/agent/analyst-brief";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { defaultSince, headlinesText } from "@/lib/agent/tools/get-news";
import { fundsBoardText } from "@/lib/market-data/funds-board";
import { STANDIN_FUNDS_BOARD } from "@/lib/market-data/__fixtures__/funds-board-standin";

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

/** The market as get_market_context says it; in full, with the industry funds against the S&P. */
const MARKET = `### Market numbers (as of Thu, Nov 12, 10:00 AM ET)\n${marketNumbersText(STANDIN_MARKET_NUMBERS)}`;
const MARKET_FULL = `${MARKET}\n\n${fundsBoardText(STANDIN_FUNDS_BOARD)}`;
/** The Market Reviewer's digest as get_writeups gives it. */
const DIGEST = "## Market Reviewer's write-up\nWritten Thu, Nov 12:\n\n### Market overview\nStocks slipped.";

/** The market and its digest as a replay's calls read them (recordedReply), and the account and its digest as they print. */
const PIECES: PortfolioPiece[] = [
  { id: "market_numbers", text: MARKET },
  { id: "market_digest", text: DIGEST },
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
} as StockTable;

/** The same stocks as an analyst's get_stocks read hands them to the model: the analyst's own stocks (the_book on an analyst's run, and on the chat pinned to one). */
const OUR_STOCKS = recordedReadText({ summary: "3 stocks: 2 held, 1 watched.", data: { stocks: TABLE } });

export interface AgentSample {
  /** The case it is built on, in a few words. */
  from: string;
  build: (record: AgentRecord) => { request: BuiltRequest; newest?: BuiltNewest };
}

const triggerArgs = (c: object) => ({ ...(c as never as Parameters<typeof triggerRunRequest>[0]), portfolioPieces: PIECES });
const writerOpts = (c: object) => c as never as Parameters<typeof writerRequest>[0];

export const AGENT_SAMPLES: Partial<Record<AgentId, AgentSample>> = {
  portfolio_manager: {
    from: "the stand-in book, with the market's digest and its own last write-up",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        // What its calls read: the analysts, the market, the Market Reviewer's digest and its own last write-up, the account, the book, the trades waiting.
        calls: answered(record, { environment: "PAPER" }, {
          get_analysts: analystsTable([CASE_ANALYST_LINE]),
          get_market_context: MARKET_FULL,
          get_writeups: [DIGEST, "## Portfolio Manager's write-up\nWritten Tue, Nov 10:\n\n### Where the money is\nTwo stocks, one industry."],
          get_positions: portfolioPieceText(STANDIN_SNAPSHOT),
          get_stocks: OUR_STOCKS,
          get_trades: "No trades waiting for the owner.",
        }),
      }),
    }),
  },
  look_back: {
    from: "the stand-in book, with its last write-up",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        // What its calls read: the analysts, the market's numbers, its own last write-up and the desk review's, the book.
        calls: answered(record, { environment: "PAPER" }, {
          get_analysts: analystsTable([CASE_ANALYST_LINE]),
          get_market_context: MARKET,
          get_writeups: [
            "## Look back's write-up\nWritten Fri, Nov 6:\n\n### Act on now\nCCC ran 12% past its buy line with no buy: a note for its analyst.",
            "## Desk review's write-up\nWritten Sun, Nov 1:\n\n### Suggestions\nMomentum Leaders: trade size $5,000 → $4,000. Its last six buys lost 2% each while the S&P rose.",
          ],
          get_stocks: OUR_STOCKS,
        }),
      }),
    }),
  },
  desk_review: {
    from: "the stand-in book, with the month's look backs",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        // What its calls read: the analysts with what each may cover, the market with its industries, the account with the record by analyst and by playbook, the month's look backs, its own last write-up (none on its first run).
        calls: answered(record, { environment: "PAPER" }, {
          get_analysts: analystsTable([CASE_ANALYST_LINE]),
          get_market_context: MARKET_FULL,
          get_positions: [
            `${portfolioPieceText(STANDIN_SNAPSHOT)}\n\n4 positions sold. By analyst:\n- Momentum Leaders: 4 sold, 2 won, made $1,240, lost $910, average 0.4R, gave back 38% of the high; the S&P +2.1% over the same days`,
            `${portfolioPieceText(STANDIN_SNAPSHOT)}\n\n4 positions sold. By playbook:\n- Base breakout: 3 sold, 2 won, made $1,240, lost $560, average 0.6R\n- none: 1 sold, lost $350`,
          ],
          get_writeups: [
            "## Look back's write-ups\nWritten Fri, Nov 6:\n\n### Act on now\nCCC ran 12% past its buy line with no buy: a note for its analyst.",
            "No Desk review write-up yet.",
          ],
        }),
      }),
    }),
  },
  market_reviewer: {
    from: "the stand-in book, its two holdings and a watch",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        // What its calls read: the market and its last digest, the book, the headlines on it since the close before the last session, then its filings, reports and big moves (each in the tool's own words).
        calls: answered(record, {}, { get_market_context: MARKET_FULL, get_writeups: "## Market Reviewer's write-up\nWritten Wed, Nov 11:\n\n### Market overview\nStocks slipped on rates.", get_news: headlinesText(new Map([["AAA", [{ title: "AAA cuts its full-year outlook", source: "Wire", at: new Date("2026-11-12T11:30:00Z") }]], ["BBB", []], ["CCC", []]]), defaultSince(SAMPLE_NOW), SAMPLE_NOW), get_sec_filings: "- CCC 2026-11-11: 8-K: entry into a material agreement · material", get_stocks: [OUR_STOCKS, "No reports in the last 2 sessions.", "None up 5% or more in the last session.", "None down 5% or more in the last session."] }),
      }),
    }),
  },
  portfolio_digest: {
    from: "the stand-in book's day, one the Portfolio Manager ran on",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER" }, {
        // What its calls read: the account, its holdings, the day's trades.
        calls: answered(record, {}, { get_positions: portfolioPieceText(STANDIN_SNAPSHOT), get_stocks: OUR_STOCKS, get_trades: "No trades today." }),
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
      // The analyst's playbooks and the watch's own, as get_playbooks says them.
      const playbooks = playbooksText({ name: "Tech Leaders", setups: [getSetup("BASE_BREAKOUT")!, getSetup("MA_PULLBACK")!] }, { ticker: c.stock.ticker, own: getSetup("BASE_BREAKOUT")! }, (id) => playbookTemplates(null, id));
      return { request: triggerRunRequest({ ...triggerArgs(c), playbooks }, { more: "" }, SAMPLE_NOW) };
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
            // Its playbooks as get_playbooks says them: the analyst's, then the stock's own.
          calls: answered(record, {}, { get_playbooks: playbooksText({ name: "Tech Leaders", setups: [getSetup("BASE_BREAKOUT")!, getSetup("MA_PULLBACK")!] }, { ticker: held.ticker, own: getSetup("BASE_BREAKOUT") }, (id) => playbookTemplates(null, id)) }),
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
    // Its up-front reads before the message: the pinned analyst, the account, its held stocks, the market, the digest.
    build: () => ({
      request: chatRequest("PAPER"),
      newest: chatNewest(SAMPLE_NOW, "PAPER", answered(CHAT, { analystId: CHAT_CASES.pinned.scopedAnalyst.id }, { get_analysts: analystsTable([CASE_ANALYST_LINE]), get_positions: portfolioPieceText(STANDIN_SNAPSHOT), get_stocks: OUR_STOCKS, get_market_context: MARKET, get_writeups: DIGEST })),
    }),
  },
  discovery_earnings_winners: {
    from: "the morning case's analyst and the stand-in book, with the post-earnings drift playbook, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_playbooks: namedPlaybooksText([getSetup("PEAD")!], (id) => playbookTemplates(null, id)) }),
      }),
    }),
  },
  discovery_second_look: {
    from: "the morning case's analyst and the stand-in book, with the post-earnings drift and pullback playbooks, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_playbooks: namedPlaybooksText([getSetup("PEAD")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id)) }),
      }),
    }),
  },
  discovery_leaders: {
    from: "the morning case's analyst and the stand-in book, with the base breakout, momentum flag and pullback playbooks, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_playbooks: namedPlaybooksText([getSetup("BASE_BREAKOUT")!, getSetup("MOMENTUM_FLAG")!, getSetup("MA_PULLBACK")!], (id) => playbookTemplates(null, id)) }),
      }),
    }),
  },
  discovery_fda_dates: {
    from: "the morning case's analyst and the stand-in book, with the pre-catalyst run-up playbook in its one text, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_playbooks: namedPlaybooksText([getSetup("PRE_CATALYST")!], (id) => playbookTemplates(null, id)) }),
      }),
    }),
  },
  discovery_quality_bench: {
    from: "the morning case's analyst and the stand-in book, with the compounder playbook in its one text, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_playbooks: namedPlaybooksText([getSetup("COMPOUNDER_ACCUMULATION")!], (id) => playbookTemplates(null, id)) }),
      }),
    }),
  },
  discovery_fundamental_acceleration: {
    from: "the morning case's analyst, with its screen on an evening nothing matched, on its schedule's kickoff",
    build: (record) => ({
      request: composeAgentRequest(record, { now: SAMPLE_NOW, environment: "PAPER", message: SCHEDULE.find((l) => l.agent === record.id)?.message }, {
        calls: answered(record, { analystId: null }, { get_analysts: analystBrief(MORNING_CASES.full.analyst as never), get_stocks: "0 of 5,640 in the Nov 11 close's table match." }),
      }),
    }),
  },
};
