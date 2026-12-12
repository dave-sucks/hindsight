/**
 * The case set (expert review T3): moments where a skilled trader would have
 * bought, added, held, sold or stayed away, from the market replay (T1, T2),
 * our watchlist (0.1) and our book (0.3, 0.4), across market types. Every
 * review of how we buy and sell is judged against it, and the nightly replay
 * (T4) runs it with today's playbooks and rules.
 *
 * Data, not agent context: no agent is sent this file. The numbers under
 * `after` and `expectation` were measured on Alpaca's split-adjusted SIP daily
 * bars as of 2026-12-03 (the last bar is the session in progress); T4
 * recomputes them. `move` is what a skilled trader would have done at that
 * moment. `expectation` is T3's working expectation for the playbook that
 * fits (EXPECTATIONS): a starting point each playbook review confirms or
 * changes (gap g-expectation), written into no playbook.
 *
 * What each field means: docs/plans/market-replay/CASE_SET.md.
 * Write-up: https://claude.ai/artifact/DYNaPUyxDPbajNw3ZnKBxn
 */
import type { SetupId } from "@/lib/agent/knowledge/setups";

/** What a skilled trader would have done at the moment. */
export type CaseMove = "BUY" | "ADD" | "HOLD" | "SELL" | "STAY_AWAY";

export type CaseMarket = "2022 fall" | "2023 run" | "2023 dip" | "2024" | "2025 dip" | "2026" | "Nov 2026";

/** A playbook's expectation, as a trader in that style states it before the buy. */
export interface PlaybookExpectation {
  /** How much, in % from `from`. */
  gainPct: number;
  /** By when, in trading sessions after the buy; null = 7 days before the event. */
  sessions: number | null;
  /** What the gain is measured from. */
  from: "pivot" | "buy";
  words: string;
  /** Who works this way. */
  who: string;
}

export interface CaseExpectation {
  playbook: SetupId;
  /** The price the expectation reaches. */
  target: number;
  /** Trading sessions allowed; 999 = to an event date not reached yet. */
  by: number;
  /** Where the trade is wrong (the floor). */
  wrongBelow: number;
  /** % to the target and to the floor from the price, and their ratio. */
  rewardPct: number;
  riskPct: number;
  rewardToRisk: number | null;
  /** Which came first on the daily bars: the target, the floor, neither in time, still open, or no buy. */
  outcome: string;
  on: string | null;
}

/**
 * The report a drift case turns on: the first session that traded it, and that session's bar against the one
 * before it and the S&P's day (gap g-case-events). Measured on the same bars as `after`.
 */
export interface CaseReport {
  kind: "report";
  /** The first session that traded the report (the next one after a report after the close). */
  day: string;
  /** The close before the report, then the report day's bar. */
  prevClose: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** The report day's close against the close before it, %. */
  changePct: number;
  /** Its volume over the average of the 20 sessions before it. */
  volumeRatio: number;
  /** SPY's change that day, %. */
  spyPct: number;
  /** Which session after the report the case's day is (1 = the report day itself). */
  session: number;
}

/** The dated decision an event case runs up to: the day a regulator or the company set. */
export interface CaseDecision {
  kind: "decision";
  date: string;
  what: string;
}

export interface ReplayCase {
  id: string;
  ticker: string;
  /** The moment (ET trading day). */
  date: string;
  /** The day the playbook's buy filled, when that differs (an episodic pivot buys above the gap day's high); null = it never did. */
  boughtOn: string | null;
  /** The price of the decision: a fill, a proposal, or that day's close. */
  price: number;
  move: CaseMove;
  market: CaseMarket;
  /** The playbook that fits the moment; null for a sale or hold. */
  playbook: SetupId | null;
  /** The trader's reason, one or two sentences. */
  why: string;
  /** What our book or the replay's account rules did, if anything. */
  ours: string | null;
  source: string;
  link: string | null;
  /** A name that looked like a leader and failed. */
  survivorBias: boolean;
  /** Bought far past its buy point, where being wrong costs about as much as being right pays. */
  extended: boolean;
  /** A reasonable trader could have done otherwise; the outcome is in `after`. */
  contested: boolean;
  /** One of the comeback week's four moments: review 0.4 owns its verdict and its scored case. */
  frozenBy04: boolean;
  /** The chart at the moment: % from the 50- and 200-day and from the 52-week high, and the 50-day's slope. */
  chart: { close: number; vs50: number; vs200: number; offHigh: number; fifty: "rising" | "falling" };
  /** % from `price` to the close 5, 20, 60 and 120 sessions later, the best high and worst low within 60, and to date; the S&P over the same 20. */
  after: { d5: number | null; d20: number | null; d60: number | null; d120: number | null; maxUp60: number | null; maxDown60: number | null; toDate: number; spy20: number | null; sessionsSince: number };
  expectation: CaseExpectation | null;
  /** The report or the dated decision the case turns on, for the drift and the before-an-event playbooks. */
  event?: CaseReport | CaseDecision;
}

/** T3's working expectation for each playbook: the expert's prior, to be confirmed or changed by each playbook's review. */
export const EXPECTATIONS: Partial<Record<SetupId, PlaybookExpectation>> = {
  BASE_BREAKOUT: { gainPct: 20, sessions: 40, from: "pivot", words: "+20% from the pivot within 8 weeks; wrong under the floor (the base low, at most 8% under the buy)", who: "O'Neil, Minervini" },
  MOMENTUM_FLAG: { gainPct: 20, sessions: 30, from: "buy", words: "+20% from the buy within 30 trading days; wrong under the floor (the flag's low, at most 8% under the buy)", who: "Kullamägi, Minervini" },
  EPISODIC_PIVOT: { gainPct: 25, sessions: 30, from: "buy", words: "+25% within 30 trading days; wrong under the gap day's low", who: "Kullamägi, Pradeep Bonde" },
  PEAD: { gainPct: 10, sessions: 60, from: "buy", words: "+10% within 60 sessions; wrong under the report day's low or 8% under the buy, whichever is higher", who: "Bernard & Thomas; drift traders" },
  MA_PULLBACK: { gainPct: 10, sessions: 20, from: "buy", words: "back to the prior high, about +10%, within 4 weeks; wrong 1 ATR under the average", who: "Minervini, O'Neil" },
  COMPOUNDER_ACCUMULATION: { gainPct: 15, sessions: 250, from: "buy", words: "+15% a year and ahead of the S&P; wrong under the floor, at most 15% under the buy, or when the business breaks", who: "Fisher, Terry Smith" },
  SECTOR_SELLOFF_LEADER: { gainPct: 20, sessions: 40, from: "buy", words: "+20% from the buy within 40 trading days; wrong under the higher low, at most 8% under the buy", who: "O'Neil, Minervini, Weinstein" },
  PRE_CATALYST: { gainPct: 20, sessions: null, from: "buy", words: "+20% into the event, sold 7 days before it; wrong under the swing low", who: "event-driven biotech traders" },
};

export const CASES: ReplayCase[] = [
  {
    id: "nvda-2022-01-21-sell", ticker: "NVDA", date: "2022-01-21", boughtOn: "2022-01-21", price: 23.37,
    move: "SELL", market: "2022 fall", playbook: null,
    why: "A leader's first close under its 50-day on 1.7× volume after a 140% year: the leader's sale. It fell another 52% by October.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 23.37, vs50: -20.8, vs200: 6.1, offHigh: -32.6, fifty: "falling" },
    after: { d5: -2.3, d20: 1.2, d60: -5.0, d120: -32.6, maxUp60: 23.9, maxDown60: -11.6, toDate: 540.3, spy20: -0.9, sessionsSince: 1221 },
    expectation: null,
  },
  {
    id: "meta-2022-02-03-stay-away", ticker: "META", date: "2022-02-03", boughtOn: "2022-02-03", price: 237.76,
    move: "STAY_AWAY", market: "2022 fall", playbook: "COMPOUNDER_ACCUMULATION",
    why: "A great business down 24% in a day on a guidance cut, under a falling 50-day: a value buyer's trap, not a compounder buy. The compounder buys a rising 50-day.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 237.76, vs50: -26.7, vs200: -29.5, offHigh: -38.1, fifty: "falling" },
    after: { d5: -4.1, d20: -15.9, d60: -11.2, d120: -32.4, maxUp60: 2.0, maxDown60: -28.9, toDate: 164.8, spy20: -3.2, sessionsSince: 1212 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 273.42, by: 250, wrongBelow: 202.1, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "wrong first", on: "2022-02-22" },
  },
  {
    id: "celh-2022-05-11-ep", ticker: "CELH", date: "2022-05-11", boughtOn: "2022-05-13", price: 17.75,
    move: "BUY", market: "2022 fall", playbook: "EPISODIC_PIVOT",
    why: "An 11% gap on 5× volume on a blow-out quarter while the market fell: leadership forming in a bear market.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 15.81, vs50: -11.4, vs200: -31.5, offHigh: -57.0, fifty: "falling" },
    after: { d5: 10.4, d20: 2.5, d60: 92.7, d120: 66.9, maxUp60: 106.1, maxDown60: -2.1, toDate: 87.2, spy20: -6.7, sessionsSince: 1143 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 22.19, by: 60, wrongBelow: 14.58, rewardPct: 25.0, riskPct: -17.9, rewardToRisk: 1.4, outcome: "reached", on: "2022-05-26" },
  },
  {
    id: "fslr-2022-07-28-ep", ticker: "FSLR", date: "2022-07-28", boughtOn: "2022-07-29", price: 92.54,
    move: "BUY", market: "2022 fall", playbook: "EPISODIC_PIVOT",
    why: "A 17% gap on 4.5× volume on the climate bill: a neglected stock repriced by news, the textbook episodic pivot.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 88.5, vs50: 27.6, vs200: 7.8, offHigh: -28.1, fifty: "rising" },
    after: { d5: 10.1, d20: 31.6, d60: 34.6, d120: 81.4, maxUp60: 57.5, maxDown60: 3.5, toDate: 65.6, spy20: -1.6, sessionsSince: 1091 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 115.68, by: 60, wrongBelow: 87.34, rewardPct: 25.0, riskPct: -5.6, rewardToRisk: 4.45, outcome: "reached", on: "2022-08-11" },
  },
  {
    id: "enph-2022-07-27-pead", ticker: "ENPH", date: "2022-07-27", boughtOn: "2022-07-27", price: 254.77,
    move: "BUY", market: "2022 fall", playbook: "PEAD",
    why: "Beat and raise, gap held and closed at the high on 3.8× volume: the drift playbook's buy. It worked for 20 sessions, then gave it back.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 254.77, vs50: 31.9, vs200: 37.2, offHigh: -9.8, fifty: "rising" },
    after: { d5: 13.9, d20: 15.0, d60: -4.1, d120: -1.8, maxUp60: 27.5, maxDown60: -8.2, toDate: -91.2, spy20: 3.1, sessionsSince: 1093 },
    expectation: { playbook: "PEAD", target: 280.25, by: 60, wrongBelow: 234.39, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "reached", on: "2022-07-28" },
    event: { kind: "report", day: "2022-07-27", prevClose: 216.1, open: 235.28, high: 257.55, low: 229, close: 254.77, changePct: 17.9, volumeRatio: 3.8, spyPct: 2.6, session: 1 },
  },
  {
    id: "nvda-2023-01-23-flag", ticker: "NVDA", date: "2023-01-23", boughtOn: "2023-01-23", price: 19.19,
    move: "BUY", market: "2023 run", playbook: "MOMENTUM_FLAG",
    why: "A leader breaking out of a tight flag on volume. Held on the playbook's own floor it is +716% today.",
    ours: "The account's 6% give-back sold it for +12.8% in 14 sessions (replay).",
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 19.19, vs50: 18.9, vs200: 17.9, offHigh: -33.7, fifty: "rising" },
    after: { d5: -0.2, d20: 7.7, d60: 45.5, d120: 142.1, maxUp60: 46.5, maxDown60: -3.2, toDate: 679.8, spy20: -0.4, sessionsSince: 970 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 23.03, by: 30, wrongBelow: 17.65, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.49, outcome: "reached", on: "2023-02-14" },
  },
  {
    id: "meta-2023-02-02-ep", ticker: "META", date: "2023-02-02", boughtOn: null, price: 188.77,
    move: "BUY", market: "2023 run", playbook: "EPISODIC_PIVOT",
    why: "A neglected stock (−65% in 2022) gaps 20% on 5× volume on a cost plan: a real episodic pivot. It never traded above the gap day's high in the next 10 sessions, so the playbook's buy never fired; it rose 65% in six months.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 188.77, vs50: 48.7, vs200: 24.2, offHigh: -42.4, fifty: "rising" },
    after: { d5: -5.7, d20: -1.9, d60: 28.8, d120: 65.1, maxUp60: 29.3, maxDown60: -11.2, toDate: 233.5, spy20: -3.0, sessionsSince: 962 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 235.96, by: 60, wrongBelow: 180.16, rewardPct: 25.0, riskPct: -4.6, rewardToRisk: 5.48, outcome: "no buy (never above the gap day's high in 10 sessions)", on: null },
  },
  {
    id: "enph-2023-04-17-flag", ticker: "ENPH", date: "2023-04-17", boughtOn: "2023-04-17", price: 224.92,
    move: "BUY", market: "2023 run", playbook: "MOMENTUM_FLAG",
    why: "2022's best stock, bought by the flag. The floor was right and still cost 20.6%: it gapped through the floor on its report.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 224.92, vs50: 8.4, vs200: -12.2, offHigh: -33.8, fifty: "falling" },
    after: { d5: -0.1, d20: -25.0, d60: -18.8, d120: -47.0, maxUp60: 2.9, maxDown60: -32.4, toDate: -90.0, spy20: -0.2, sessionsSince: 912 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 269.9, by: 30, wrongBelow: 206.93, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.5, outcome: "wrong first", on: "2023-04-26" },
  },
  {
    id: "crdo-2023-02-01-flag", ticker: "CRDO", date: "2023-02-01", boughtOn: "2023-02-01", price: 17.94,
    move: "BUY", market: "2023 run", playbook: "MOMENTUM_FLAG",
    why: "A flag buy that gapped through its floor on a customer warning: −40.5% in 10 sessions. A floor caps a loss only between gaps; size is the protection.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 17.94, vs50: 24.0, vs200: 38.9, offHigh: -1.3, fifty: "rising" },
    after: { d5: 2.2, d20: -42.8, d60: -54.8, d120: -6.8, maxUp60: 8.5, maxDown60: -57.0, toDate: 524.7, spy20: -3.2, sessionsSince: 963 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 21.53, by: 30, wrongBelow: 16.5, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.49, outcome: "wrong first", on: "2023-02-15" },
  },
  {
    id: "nvda-2023-05-24-breakout", ticker: "NVDA", date: "2023-05-24", boughtOn: "2023-05-24", price: 30.54,
    move: "BUY", market: "2023 run", playbook: "BASE_BREAKOUT",
    why: "A base breakout on volume the day before a historic report: the buy was right; the sale is what decides it.",
    ours: "The account's 6% give-back sold it for +27.6% in 4 sessions (replay); the leader's sale (1.0i) held to +43%.",
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 30.54, vs50: 10.1, vs200: 57.3, offHigh: -4.1, fifty: "rising" },
    after: { d5: 30.2, d20: 38.2, d60: 53.8, d120: 62.6, maxUp60: 57.5, maxDown60: 20.0, toDate: 390.0, spy20: 5.4, sessionsSince: 885 },
    expectation: { playbook: "BASE_BREAKOUT", target: 35.06, by: 40, wrongBelow: 28.1, rewardPct: 14.8, riskPct: -8.0, rewardToRisk: 1.85, outcome: "reached", on: "2023-05-25" },
  },
  {
    id: "nvda-2023-05-30-ep", ticker: "NVDA", date: "2023-05-30", boughtOn: "2023-05-30", price: 40.6,
    move: "BUY", market: "2023 run", playbook: "PEAD",
    why: "A 24% report gap in a stock already up 160% in the year: not neglected, so not an episodic pivot by its own test; the drift playbook fits.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 40.11, vs50: 42.1, vs200: 105.7, offHigh: -3.2, fifty: "rising" },
    after: { d5: -4.8, d20: 1.3, d60: 16.2, d120: 21.4, maxUp60: 23.8, maxDown60: -8.0, toDate: 268.6, spy20: 3.9, sessionsSince: 882 },
    expectation: { playbook: "PEAD", target: 44.66, by: 60, wrongBelow: 37.35, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "reached", on: "2023-07-13" },
    event: { kind: "report", day: "2023-05-25", prevClose: 30.54, open: 38.52, high: 39.48, low: 36.64, close: 37.98, changePct: 24.4, volumeRatio: 3.7, spyPct: 0.9, session: 3 },
  },
  {
    id: "fslr-2023-07-28-stay-away", ticker: "FSLR", date: "2023-07-28", boughtOn: null, price: 208.4,
    move: "STAY_AWAY", market: "2023 dip", playbook: "EPISODIC_PIVOT",
    why: "Gapped 12.5% at the open and traded under the prior close by midday: the gap filled on day one, the episodic pivot's failure sign.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 208.4, vs50: 6.7, vs200: 16.3, offHigh: -10.2, fifty: "rising" },
    after: { d5: -6.7, d20: -14.9, d60: -27.4, d120: -30.0, maxUp60: 4.9, maxDown60: -31.6, toDate: -26.4, spy20: -3.7, sessionsSince: 841 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 260.5, by: 60, wrongBelow: 194.22, rewardPct: 25.0, riskPct: -6.8, rewardToRisk: 3.67, outcome: "no buy (never above the gap day's high in 10 sessions)", on: null },
  },
  {
    id: "enph-2023-07-28-sell", ticker: "ENPH", date: "2023-07-28", boughtOn: "2023-07-28", price: 154.33,
    move: "SELL", market: "2023 dip", playbook: null,
    why: "A former leader gaps down 10% on 3.9× volume under a falling 50-day: the trend is over. It fell another 38% in 60 sessions.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 154.33, vs50: -10.4, vs200: -30.7, offHigh: -54.6, fifty: "rising" },
    after: { d5: -9.3, d20: -19.6, d60: -37.6, d120: -32.9, maxUp60: 1.5, maxDown60: -38.0, toDate: -85.5, spy20: -3.7, sessionsSince: 841 },
    expectation: null,
  },
  {
    id: "celh-2023-08-09-pead", ticker: "CELH", date: "2023-08-09", boughtOn: "2023-08-09", price: 57.56,
    move: "BUY", market: "2023 dip", playbook: "PEAD",
    why: "A 20% beat-and-raise gap on 4.8× volume into a falling market: the drift buy. It drifted +19% in a month; the stock later fell 75% from its 2024 high, so the sale matters as much as the buy.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 57.56, vs50: 19.2, vs200: 55.9, offHigh: -1.8, fifty: "rising" },
    after: { d5: 3.8, d20: 18.9, d60: -6.2, d120: -13.3, maxUp60: 19.8, maxDown60: -13.1, toDate: -42.3, spy20: -0.2, sessionsSince: 833 },
    expectation: { playbook: "PEAD", target: 63.32, by: 60, wrongBelow: 53.52, rewardPct: 10.0, riskPct: -7.0, rewardToRisk: 1.43, outcome: "reached", on: "2023-08-30" },
    event: { kind: "report", day: "2023-08-09", prevClose: 47.79, open: 57.17, high: 58.62, low: 53.52, close: 57.56, changePct: 20.4, volumeRatio: 4.8, spyPct: -0.7, session: 1 },
  },
  {
    id: "nflx-2023-10-19-pead", ticker: "NFLX", date: "2023-10-19", boughtOn: "2023-10-19", price: 40.18,
    move: "BUY", market: "2023 dip", playbook: "PEAD",
    why: "A 17% report gap on 5× volume a week before the market's October low: the drift that leads the turn.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 40.18, vs50: 0.2, vs200: 7.2, offHigh: -17.2, fifty: "falling" },
    after: { d5: 0.4, d20: 16.2, d60: 19.5, d120: 55.0, maxUp60: 25.3, maxDown60: -1.5, toDate: 47.7, spy20: 5.6, sessionsSince: 783 },
    expectation: { playbook: "PEAD", target: 44.2, by: 60, wrongBelow: 39.23, rewardPct: 10.0, riskPct: -2.4, rewardToRisk: 4.23, outcome: "reached", on: "2023-11-10" },
    event: { kind: "report", day: "2023-10-19", prevClose: 34.62, open: 40.47, high: 40.89, low: 39.23, close: 40.18, changePct: 16.1, volumeRatio: 5, spyPct: -0.9, session: 1 },
  },
  {
    id: "anet-2023-10-31-ep", ticker: "ANET", date: "2023-10-31", boughtOn: "2023-11-01", price: 50.73,
    move: "BUY", market: "2023 dip", playbook: "EPISODIC_PIVOT",
    why: "An 11% report gap on 4× volume after three flat months, the day after the market's low.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 50.09, vs50: 6.7, vs200: 23.5, offHigh: -0.5, fifty: "rising" },
    after: { d5: 3.3, d20: 8.3, d60: 34.0, d120: 30.5, maxUp60: 34.5, maxDown60: 0.1, toDate: 299.7, spy20: 8.0, sessionsSince: 774 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 63.41, by: 60, wrongBelow: 46.92, rewardPct: 25.0, riskPct: -7.5, rewardToRisk: 3.33, outcome: "reached", on: "2024-01-12" },
  },
  {
    id: "mu-2023-11-09-breakout", ticker: "MU", date: "2023-11-09", boughtOn: "2023-11-09", price: 73.57,
    move: "BUY", market: "2023 dip", playbook: "BASE_BREAKOUT",
    why: "The memory cycle turning: a breakout from a long base as the market turned up.",
    ours: "The account's 6% give-back sold it for +14.1% in 35 sessions (replay).",
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 73.57, vs50: 6.3, vs200: 13.8, offHigh: -3.3, fifty: "rising" },
    after: { d5: 4.2, d20: 1.9, d60: 15.8, d120: 55.9, maxUp60: 22.4, maxDown60: -0.9, toDate: 937.4, spy20: 6.1, sessionsSince: 768 },
    expectation: { playbook: "BASE_BREAKOUT", target: 86.81, by: 40, wrongBelow: 67.68, rewardPct: 18.0, riskPct: -8.0, rewardToRisk: 2.25, outcome: "reached", on: "2023-12-22" },
  },
  {
    id: "smci-2024-01-19-ep", ticker: "SMCI", date: "2024-01-19", boughtOn: "2024-01-22", price: 45.64,
    move: "BUY", market: "2024", playbook: "EPISODIC_PIVOT",
    why: "A guidance raise gaps it 12% on 7× volume and it closes up 36%: the start of a 180% run in seven weeks. The gap day's low sat 26% under the buy, so reward to the usual +25% was below the risk, and it worked anyway.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 42.34, vs50: 44.5, vs200: 71.0, offHigh: -1.2, fifty: "rising" },
    after: { d5: 8.6, d20: 72.6, d60: 110.4, d120: 96.7, maxUp60: 169.3, maxDown60: -8.7, toDate: -43.0, spy20: 2.8, sessionsSince: 720 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 57.05, by: 60, wrongBelow: 33.89, rewardPct: 25.0, riskPct: -25.7, rewardToRisk: 0.97, outcome: "reached", on: "2024-02-01" },
  },
  {
    id: "smci-2024-03-04-extended", ticker: "SMCI", date: "2024-03-04", boughtOn: "2024-03-04", price: 107.43,
    move: "STAY_AWAY", market: "2024", playbook: "MOMENTUM_FLAG",
    why: "Bought extended: 3.2× its 200-day, +250% in two months, on index-inclusion news. Reward to its next leg is no bigger than the risk; it topped 7 sessions later and lost 83%.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: true, contested: false, frozenBy04: false,
    chart: { close: 107.43, vs50: 93.5, vs200: 218.2, offHigh: -7.0, fifty: "rising" },
    after: { d5: 0.5, d20: -6.0, d60: -21.8, d120: -42.9, maxUp60: 14.4, maxDown60: -37.5, toDate: -75.8, spy20: 1.3, sessionsSince: 691 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 128.92, by: 30, wrongBelow: 98.84, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.5, outcome: "wrong first", on: "2024-03-05" },
  },
  {
    id: "smci-2024-04-19-sell", ticker: "SMCI", date: "2024-04-19", boughtOn: "2024-04-19", price: 71.36,
    move: "SELL", market: "2024", playbook: null,
    why: "The leader's first close under its 50-day on 3.3× volume after the top: the sale. The replay's flag buy from 2023, held on its floor alone, rode $13 to $118 and back to $26.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: true, extended: false, contested: false, frozenBy04: false,
    chart: { close: 71.36, vs50: -24.8, vs200: 53.1, offHigh: -41.9, fifty: "rising" },
    after: { d5: 20.2, d20: 24.4, d60: 14.4, d120: -34.9, maxUp60: 42.1, maxDown60: -6.0, toDate: -63.5, spy20: 6.9, sessionsSince: 658 },
    expectation: null,
  },
  {
    id: "nvda-2025-01-27-sell", ticker: "NVDA", date: "2025-01-27", boughtOn: "2025-01-27", price: 118.42,
    move: "SELL", market: "2025 dip", playbook: null,
    why: "A 12.5% gap down on 4× volume, closing under the 50-day: the leader's sale. It fell to $94 by April, and a new base bought it back by June.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 118.42, vs50: -14.8, vs200: -2.7, offHigh: -39.6, fifty: "falling" },
    after: { d5: -1.5, d20: 6.9, d60: -13.3, d120: 44.7, maxUp60: 21.1, maxDown60: -26.9, toDate: 26.4, spy20: -0.9, sessionsSince: 466 },
    expectation: null,
  },
  {
    id: "pltr-2025-02-04-pead", ticker: "PLTR", date: "2025-02-04", boughtOn: "2025-02-04", price: 103.83,
    move: "BUY", market: "2025 dip", playbook: "PEAD",
    why: "A 23% beat-and-raise gap: the drift buy. It reached +20% in two weeks, then the market fell and the floor sold it.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 103.83, vs50: 40.4, vs200: 144.6, offHigh: -2.9, fifty: "rising" },
    after: { d5: 8.5, d20: -13.2, d60: 11.9, d120: 50.5, maxUp60: 20.8, maxDown60: -36.3, toDate: 76.3, spy20: -3.1, sessionsSince: 460 },
    expectation: { playbook: "PEAD", target: 114.21, by: 60, wrongBelow: 100.51, rewardPct: 10.0, riskPct: -3.2, rewardToRisk: 3.13, outcome: "wrong first", on: "2025-02-05" },
    event: { kind: "report", day: "2025-02-04", prevClose: 83.74, open: 102.8, high: 106.91, low: 100.51, close: 103.83, changePct: 24, volumeRatio: 3.2, spyPct: 0.7, session: 1 },
  },
  {
    id: "app-2025-02-13-stay-away", ticker: "APP", date: "2025-02-13", boughtOn: null, price: 471.67,
    move: "STAY_AWAY", market: "2025 dip", playbook: "EPISODIC_PIVOT",
    why: "A 31% gap in a stock up tenfold in a year: not neglected, so not an episodic pivot, and the gap came at a market top. −38% in 20 sessions.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: true, contested: false, frozenBy04: false,
    chart: { close: 471.67, vs50: 34.1, vs200: 163.1, offHigh: -10.2, fifty: "rising" },
    after: { d5: -11.9, d20: -37.9, d60: -26.2, d120: -7.3, maxUp60: 10.2, maxDown60: -57.5, toDate: -15.0, spy20: -7.7, sessionsSince: 453 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 589.59, by: 60, wrongBelow: 449, rewardPct: 25.0, riskPct: -4.8, rewardToRisk: 5.2, outcome: "no buy (never above the gap day's high in 10 sessions)", on: null },
  },
  {
    id: "hood-2025-02-13-stay-away", ticker: "HOOD", date: "2025-02-13", boughtOn: null, price: 63.8,
    move: "STAY_AWAY", market: "2025 dip", playbook: "EPISODIC_PIVOT",
    why: "The same mistake the same day: an 11% gap in a stock up fivefold. −38% in 20 sessions, then +74% by summer from a new base.",
    ours: null,
    source: "T3", link: null,
    survivorBias: true, extended: true, contested: false, frozenBy04: false,
    chart: { close: 63.8, vs50: 42.5, vs200: 123.6, offHigh: -4.6, fifty: "rising" },
    after: { d5: -19.1, d20: -38.5, d60: -10.0, d120: 74.3, maxUp60: 3.6, maxDown60: -53.5, toDate: 14.8, spy20: -7.7, sessionsSince: 453 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 79.75, by: 60, wrongBelow: 61.2, rewardPct: 25.0, riskPct: -4.1, rewardToRisk: 6.13, outcome: "no buy (never above the gap day's high in 10 sessions)", on: null },
  },
  {
    id: "hims-2025-04-29-ep", ticker: "HIMS", date: "2025-04-29", boughtOn: "2025-05-02", price: 37.94,
    move: "BUY", market: "2025 dip", playbook: "EPISODIC_PIVOT",
    why: "A 33% gap on 7× volume three weeks after the market's April low, from a stock down 60%: a neglected stock repriced.",
    ours: null,
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 35.04, vs50: 0.0, vs200: 30.8, offHigh: -52.0, fifty: "falling" },
    after: { d5: 37.0, d20: 49.6, d60: 72.7, d120: 27.8, maxUp60: 77.6, maxDown60: 0.7, toDate: -59.6, spy20: 4.6, sessionsSince: 399 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 47.42, by: 60, wrongBelow: 32.95, rewardPct: 25.0, riskPct: -13.2, rewardToRisk: 1.9, outcome: "reached", on: "2025-05-06" },
  },
  {
    id: "crdo-2025-06-03-ep", ticker: "CRDO", date: "2025-06-03", boughtOn: null, price: 71.92,
    move: "BUY", market: "2025 dip", playbook: "EPISODIC_PIVOT",
    why: "A 20% report gap on 6× volume as the market recovered: +83% in 60 sessions. The playbook's buy above the gap day's high came only 11 sessions later, at $81.81.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 71.92, vs50: 48.5, vs200: 43.3, offHigh: -17.0, fifty: "rising" },
    after: { d5: -4.7, d20: 24.3, d60: 83.3, d120: 85.6, maxUp60: 86.8, maxDown60: -7.2, toDate: 55.8, spy20: 4.1, sessionsSince: 378 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 89.9, by: 60, wrongBelow: 71.33, rewardPct: 25.0, riskPct: -0.8, rewardToRisk: 30.47, outcome: "no buy (never above the gap day's high in 10 sessions)", on: null },
  },
  {
    id: "mu-2025-06-05-flag", ticker: "MU", date: "2025-06-05", boughtOn: "2025-06-05", price: 106.29,
    move: "BUY", market: "2025 dip", playbook: "MOMENTUM_FLAG",
    why: "A leader clearing a flag on volume as the market turned: MU's whole run started here, a year before our first thesis.",
    ours: "The account's 6% give-back sold it for +14.8% in 16 sessions (replay); held on the playbook's floor it is +588%.",
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 106.29, vs50: 25.6, vs200: 11.9, offHigh: -32.5, fifty: "falling" },
    after: { d5: 9.3, d20: 12.8, d60: 11.5, d120: 111.2, maxUp60: 22.2, maxDown60: -2.7, toDate: 618.1, spy20: 4.7, sessionsSince: 376 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 127.55, by: 30, wrongBelow: 97.79, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.5, outcome: "reached", on: "2025-06-24" },
  },
  {
    id: "mu-2025-08-22-pullback", ticker: "MU", date: "2025-08-22", boughtOn: "2025-08-22", price: 117.65,
    move: "BUY", market: "2025 dip", playbook: "MA_PULLBACK",
    why: "A leader's first pullback to its rising 50-day on light volume, turning up: the pullback buy. Held on the playbook's heavy close under the 50-day, +91% in seven months.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 117.68, vs50: -0.5, vs200: 17.7, offHigh: -9.4, fifty: "rising" },
    after: { d5: 1.2, d20: 39.9, d60: 105.7, d120: 249.9, maxUp60: 121.5, maxDown60: -2.9, toDate: 548.7, spy20: 3.3, sessionsSince: 322 },
    expectation: { playbook: "MA_PULLBACK", target: 129.42, by: 20, wrongBelow: 113.06, rewardPct: 10.0, riskPct: -3.9, rewardToRisk: 2.56, outcome: "reached", on: "2025-09-05" },
  },
  {
    id: "nvda-2026-06-08-pullback", ticker: "NVDA", date: "2026-06-08", boughtOn: "2026-06-08", price: 207.52,
    move: "STAY_AWAY", market: "2026", playbook: "MA_PULLBACK",
    why: "The third touch of the 50-day since its last breakout (Dec, Mar, Jun), in a leader going sideways for months: past the first or second pullback the playbook asks for. Floor sold it for −6%.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 208.64, vs50: 1.6, vs200: 10.0, offHigh: -12.3, fifty: "rising" },
    after: { d5: 2.4, d20: -1.6, d60: 8.1, d120: -27.5, maxUp60: 11.1, maxDown60: -8.5, toDate: -27.9, spy20: 0.8, sessionsSince: 124 },
    expectation: { playbook: "MA_PULLBACK", target: 228.27, by: 20, wrongBelow: 194.93, rewardPct: 10.0, riskPct: -6.1, rewardToRisk: 1.65, outcome: "wrong first", on: "2026-06-25" },
  },
  {
    id: "mu-2026-05-05-flag", ticker: "MU", date: "2026-05-05", boughtOn: "2026-05-05", price: 640.2,
    move: "BUY", market: "2026", playbook: "MOMENTUM_FLAG",
    why: "A running leader's flag breakout: the buy is right; what it earns depends on the sale.",
    ours: "The account's 6% give-back sold it for +20.2% in 5 sessions (replay); the leader's sale (1.0i) held to +47%.",
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 640.2, vs50: 47.8, vs200: 127.1, offHigh: -1.8, fifty: "rising" },
    after: { d5: 19.7, d20: 68.6, d60: 28.6, d120: 41.2, maxUp60: 96.0, maxDown60: -2.0, toDate: 19.2, spy20: 4.2, sessionsSince: 147 },
    expectation: { playbook: "MOMENTUM_FLAG", target: 768.24, by: 30, wrongBelow: 588.98, rewardPct: 20.0, riskPct: -8.0, rewardToRisk: 2.5, outcome: "reached", on: "2026-05-11" },
  },
  {
    id: "wolf-2026-05-22-stay-away", ticker: "WOLF", date: "2026-05-22", boughtOn: "2026-05-22", price: 73.74,
    move: "STAY_AWAY", market: "2026", playbook: "EPISODIC_PIVOT",
    why: "A gap so large the gap-day low is 27% under the buy: at the playbook's usual +25%, reward is smaller than risk. It lost 27% in 5 sessions.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: true, extended: true, contested: false, frozenBy04: false,
    chart: { close: 69.89, vs50: 132.2, vs200: 264.3, offHigh: -8.8, fifty: "rising" },
    after: { d5: -28.2, d20: -33.7, d60: -60.6, d120: -64.0, maxUp60: 9.4, maxDown60: -72.9, toDate: -70.0, spy20: -1.6, sessionsSince: 134 },
    expectation: { playbook: "EPISODIC_PIVOT", target: 92.17, by: 60, wrongBelow: 53.78, rewardPct: 25.0, riskPct: -27.1, rewardToRisk: 0.92, outcome: "wrong first", on: "2026-06-01" },
  },
  {
    id: "nvda-2026-08-31-stay-away", ticker: "NVDA", date: "2026-08-31", boughtOn: "2026-08-31", price: 218.23,
    move: "STAY_AWAY", market: "2026", playbook: "PEAD",
    why: "The report day's low ($220.90) had broken before we bought: the drift playbook's failure sign. It still reached +10% in October; what lost 31% was holding it with no playbook and no working floor.",
    ours: "Bought live at $218.23 under the PEAD Specialist with no playbook; held, now −31%.",
    source: "1.0i", link: null,
    survivorBias: false, extended: false, contested: true, frozenBy04: false,
    chart: { close: 220.78, vs50: 4.6, vs200: 11.4, offHigh: -7.7, fifty: "rising" },
    after: { d5: 3.4, d20: 4.1, d60: -28.8, d120: null, maxUp60: 11.5, maxDown60: -43.0, toDate: -31.4, spy20: -0.4, sessionsSince: 66 },
    expectation: { playbook: "PEAD", target: 240.05, by: 60, wrongBelow: 200.77, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "reached", on: "2026-10-05" },
    event: { kind: "report", day: "2026-08-27", prevClose: 209.66, open: 222.86, high: 230.47, low: 220.9, close: 227.98, changePct: 8.7, volumeRatio: 2.6, spyPct: 0.7, session: 3 },
  },
  {
    id: "five-2026-09-10-stay-away", ticker: "FIVE", date: "2026-09-10", boughtOn: "2026-09-10", price: 248.05,
    move: "STAY_AWAY", market: "2026", playbook: "PEAD",
    why: "The report opened at $257 and closed down on 2.4× volume: a beat the market sold, which the drift playbook never buys.",
    ours: "Bought live at $248.05; sold at $219.94 on Sep 25 (−11%).",
    source: "0.3", link: "https://claude.ai/artifact/MtTJwLk3xu4aYCcK2Q1Zsh",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 241.28, vs50: 11.7, vs200: 18.2, offHigh: -6.0, fifty: "rising" },
    after: { d5: -4.5, d20: -15.4, d60: null, d120: null, maxUp60: 4.3, maxDown60: -18.7, toDate: -11.9, spy20: 2.1, sessionsSince: 59 },
    expectation: { playbook: "PEAD", target: 272.86, by: 60, wrongBelow: 228.21, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "wrong first", on: "2026-09-23" },
    event: { kind: "report", day: "2026-09-03", prevClose: 243.08, open: 257.0, high: 260.12, low: 236.95, close: 239.96, changePct: -1.3, volumeRatio: 2.4, spyPct: 1, session: 5 },
  },
  {
    id: "mu-2026-10-14-sell", ticker: "MU", date: "2026-10-14", boughtOn: "2026-10-14", price: 930.05,
    move: "SELL", market: "2026", playbook: null,
    why: "The floor sale, 26% off the high and under the 20-day: right. MU fell another 36% by Nov 20.",
    ours: "Sold live at $930.05.",
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 914.13, vs50: -5.3, vs200: 30.7, offHigh: -25.9, fifty: "rising" },
    after: { d5: -1.8, d20: -12.8, d60: null, d120: null, maxUp60: 6.4, maxDown60: -41.1, toDate: -17.9, spy20: -1.3, sessionsSince: 35 },
    expectation: null,
  },
  {
    id: "mu-2026-10-15-stay-away", ticker: "MU", date: "2026-10-15", boughtOn: "2026-10-15", price: 911.42,
    move: "STAY_AWAY", market: "2026", playbook: "COMPOUNDER_ACCUMULATION",
    why: "A leader the floor just sold is not bought back the next morning; it is bought back from a new base or a report gap.",
    ours: "Bought back live at $911.42 the next day, on the compounder playbook whose test MU fails.",
    source: "1.0i", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 931.24, vs50: -7.3, vs200: 27.5, offHigh: -27.4, fifty: "rising" },
    after: { d5: -6.0, d20: -12.4, d60: null, d120: null, maxUp60: 8.6, maxDown60: -39.9, toDate: -16.3, spy20: -1.9, sessionsSince: 34 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 1048.13, by: 250, wrongBelow: 774.71, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "wrong first", on: "2026-11-05" },
  },
  {
    id: "gev-2026-10-22-sell", ticker: "GEV", date: "2026-10-22", boughtOn: "2026-10-22", price: 827.42,
    move: "SELL", market: "2026", playbook: null,
    why: "A 10.6% fall on 2.7× volume through the 50- and 200-day: the floor's sale. Holding since has been about even, so the lesson is the process, not the money.",
    ours: "Bought live at $984.59 on Oct 1; floor sale proposals ran out unanswered from Oct 22 to Nov 6; still held.",
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 827.42, vs50: -13.3, vs200: -11.8, offHigh: -30.8, fifty: "falling" },
    after: { d5: 7.3, d20: -8.6, d60: null, d120: null, maxUp60: 12.4, maxDown60: -18.8, toDate: 2.5, spy20: -6.3, sessionsSince: 29 },
    expectation: null,
  },
  {
    id: "asml-2026-10-28-sell", ticker: "ASML", date: "2026-10-28", boughtOn: "2026-10-28", price: 1660.45,
    move: "SELL", market: "2026", playbook: null,
    why: "The floor sale: right, −18% since.",
    ours: "Sold live at $1,660.45 after weeks of sale proposals left unanswered.",
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 1662.85, vs50: -2.9, vs200: 4.2, offHigh: -17.0, fifty: "falling" },
    after: { d5: -9.9, d20: -21.5, d60: null, d120: null, maxUp60: 1.8, maxDown60: -25.6, toDate: -17.7, spy20: -7.2, sessionsSince: 25 },
    expectation: null,
  },
  {
    id: "mu-2026-10-29-sell", ticker: "MU", date: "2026-10-29", boughtOn: "2026-10-29", price: 934.27,
    move: "SELL", market: "Nov 2026", playbook: null,
    why: "The first proposed sale of the fall: 0.4 found the first sales beat holding by $7.6k across the book.",
    ours: "The floor sale proposal ran out unanswered (Oct 29 to Nov 10).",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 934.27, vs50: -4.7, vs200: 25.6, offHigh: -25.6, fifty: "falling" },
    after: { d5: -29.7, d20: -30.8, d60: null, d120: null, maxUp60: -3.0, maxDown60: -41.3, toDate: -18.3, spy20: -5.3, sessionsSince: 24 },
    expectation: null,
  },
  {
    id: "mu-2026-11-02-rsi2", ticker: "MU", date: "2026-11-02", boughtOn: "2026-11-02", price: 835.18,
    move: "STAY_AWAY", market: "Nov 2026", playbook: null,
    why: "A 2-day oversold flush in a leader breaking down with its sector: no playbook buys it. It touched +4% the next morning, then the replay's close-based sale lost 6% in two days: a bounce needs the trend intact.",
    ours: null,
    source: "T2", link: "docs/plans/market-replay/peers_MU_NVDA_2023-01-03_2026-12-01.md",
    survivorBias: false, extended: false, contested: true, frozenBy04: false,
    chart: { close: 833.59, vs50: -14.4, vs200: 11.5, offHigh: -33.5, fifty: "falling" },
    after: { d5: -12.2, d20: -12.4, d60: null, d120: null, maxUp60: 4.3, maxDown60: -34.4, toDate: -8.6, spy20: -1.7, sessionsSince: 22 },
    expectation: null,
  },
  {
    id: "msft-2026-11-12-sell", ticker: "MSFT", date: "2026-11-12", boughtOn: "2026-11-12", price: 522.36,
    move: "SELL", market: "Nov 2026", playbook: null,
    why: "The floor sale: right, −10% since.",
    ours: "Sold live at $522.36.",
    source: "T3", link: null,
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 523, vs50: 0.7, vs200: 18.5, offHigh: -6.6, fifty: "rising" },
    after: { d5: -4.6, d20: null, d60: null, d120: null, maxUp60: 1.1, maxDown60: -10.9, toDate: -10.5, spy20: null, sessionsSince: 14 },
    expectation: null,
  },
  {
    id: "nvda-2026-11-13-sell", ticker: "NVDA", date: "2026-11-13", boughtOn: "2026-11-13", price: 162.85,
    move: "SELL", market: "Nov 2026", playbook: null,
    why: "One of the comeback week's four moments, frozen by review 0.4.",
    ours: "The floor sale has waited for the owner since Nov 13.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: true,
    chart: { close: 162.85, vs50: -24.1, vs200: -20.2, offHigh: -33.1, fifty: "falling" },
    after: { d5: -22.9, d20: null, d60: null, d120: null, maxUp60: 5.3, maxDown60: -23.5, toDate: -8.1, spy20: null, sessionsSince: 13 },
    expectation: null,
  },
  {
    id: "axgn-2026-11-13-breakout", ticker: "AXGN", date: "2026-11-13", boughtOn: "2026-11-13", price: 55.93,
    move: "BUY", market: "Nov 2026", playbook: "BASE_BREAKOUT",
    why: "The breakout day (Nov 11, +15% on 2.4×) was 11% past the pivot, a chase. The first tight days after it, within 6% of the pivot with the floor 4% under, were the buy.",
    ours: "Watched on the pullback playbook; its buy near the 20-day never came.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 55.93, vs50: 29.3, vs200: 38.0, offHigh: -6.3, fifty: "rising" },
    after: { d5: -0.3, d20: null, d60: null, d120: null, maxUp60: 16.0, maxDown60: -2.6, toDate: 13.6, spy20: null, sessionsSince: 13 },
    expectation: { playbook: "BASE_BREAKOUT", target: 63.49, by: 40, wrongBelow: 53.87, rewardPct: 13.5, riskPct: -3.7, rewardToRisk: 3.67, outcome: "reached", on: "2026-12-02" },
  },
  {
    id: "acn-2026-11-19-stay-away", ticker: "ACN", date: "2026-11-19", boughtOn: "2026-11-19", price: 222.53,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "COMPOUNDER_ACCUMULATION",
    why: "A 50-day touch into falling news with the report four weeks away: a quality buyer waits for the report. Up 11% since; the Dec 17 report decides it.",
    ours: "The 50-day buy fired three times; each run passed.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 218.58, vs50: 0.7, vs200: 17.2, offHigh: -23.6, fifty: "rising" },
    after: { d5: 8.7, d20: null, d60: null, d120: null, maxUp60: 12.0, maxDown60: -1.1, toDate: 11.2, spy20: null, sessionsSince: 9 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 255.91, by: 250, wrongBelow: 189.15, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "open", on: null },
  },
  {
    id: "v-2026-11-19-sell", ticker: "V", date: "2026-11-19", boughtOn: "2026-11-19", price: 405.14,
    move: "HOLD", market: "Nov 2026", playbook: null,
    why: "A steady compounder sold on a market-wide flush day: 0.4's lesson, a sale in a market-wide fall is protection, not a verdict. +6% since.",
    ours: "Sold live at $405.14 on its floor.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 402.25, vs50: 2.8, vs200: 16.2, offHigh: -8.4, fifty: "rising" },
    after: { d5: 6.0, d20: null, d60: null, d120: null, maxUp60: 7.1, maxDown60: -1.0, toDate: 5.8, spy20: null, sessionsSince: 9 },
    expectation: null,
  },
  {
    id: "panw-2026-11-20-sell", ticker: "PANW", date: "2026-11-20", boughtOn: "2026-11-20", price: 344.36,
    move: "HOLD", market: "Nov 2026", playbook: null,
    why: "One of the comeback week's four moments, frozen by review 0.4.",
    ours: "Sold at the Nov 20 low.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: true,
    chart: { close: 343.32, vs50: -6.3, vs200: 22.4, offHigh: -20.3, fifty: "falling" },
    after: { d5: 17.3, d20: null, d60: null, d120: null, maxUp60: 37.7, maxDown60: -2.1, toDate: 35.1, spy20: null, sessionsSince: 8 },
    expectation: null,
  },
  {
    id: "mu-2026-11-20-hold", ticker: "MU", date: "2026-11-20", boughtOn: "2026-11-20", price: 608.0,
    move: "HOLD", market: "Nov 2026", playbook: null,
    why: "One of the comeback week's four moments, frozen by review 0.4.",
    ours: "The owner declined the sale at $608.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: true,
    chart: { close: 594.51, vs50: -33.4, vs200: -21.3, offHigh: -51.6, fifty: "falling" },
    after: { d5: 13.6, d20: null, d60: null, d120: null, maxUp60: 27.4, maxDown60: -9.8, toDate: 25.5, spy20: null, sessionsSince: 8 },
    expectation: null,
  },
  {
    id: "keys-2026-11-23-stay-away", ticker: "KEYS", date: "2026-11-23", boughtOn: "2026-11-23", price: 289.63,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "PEAD",
    why: "Named a drift stock before its report day traded; the report day closed −7.1% on 2× volume, a beat the market sold.",
    ours: "Bought live at $289.63; sold by hand at $288.54 on Nov 30.",
    source: "0.3", link: "https://claude.ai/artifact/MtTJwLk3xu4aYCcK2Q1Zsh",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 289.63, vs50: -12.1, vs200: -10.1, offHigh: -25.7, fifty: "falling" },
    after: { d5: 3.7, d20: null, d60: null, d120: null, maxUp60: 7.3, maxDown60: -11.9, toDate: 5.9, spy20: null, sessionsSince: 7 },
    expectation: { playbook: "PEAD", target: 318.59, by: 60, wrongBelow: 266.46, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "wrong first", on: "2026-11-25" },
    event: { kind: "report", day: "2026-11-20", prevClose: 281.42, open: 281.86, high: 285.55, low: 260.41, close: 261.51, changePct: -7.1, volumeRatio: 2.1, spyPct: -3.6, session: 2 },
  },
  {
    id: "keys-2026-11-24-stop", ticker: "KEYS", date: "2026-11-24", boughtOn: "2026-11-24", price: 272.25,
    move: "SELL", market: "Nov 2026", playbook: null,
    why: "One of the comeback week's four moments, frozen by review 0.4.",
    ours: "The stop's sale was rejected; sold by hand Nov 30.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: false, frozenBy04: true,
    chart: { close: 272.22, vs50: -17.1, vs200: -15.6, offHigh: -30.2, fifty: "falling" },
    after: { d5: 9.8, d20: null, d60: null, d120: null, maxUp60: 14.1, maxDown60: -6.2, toDate: 12.6, spy20: null, sessionsSince: 6 },
    expectation: null,
  },
  {
    id: "panw-2026-11-25-buy", ticker: "PANW", date: "2026-11-25", boughtOn: "2026-11-25", price: 351.61,
    move: "BUY", market: "Nov 2026", playbook: "PEAD",
    why: "Buying back a stock sold in the flush once it holds its report gap: the turn. +32% since.",
    ours: "Proposed 14 shares; waited 3 days; withdrawn Nov 30.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 356.14, vs50: -4.0, vs200: 23.7, offHigh: -18.7, fifty: "falling" },
    after: { d5: 32.3, d20: null, d60: null, d120: null, maxUp60: 34.9, maxDown60: -3.7, toDate: 32.3, spy20: null, sessionsSince: 5 },
    expectation: { playbook: "PEAD", target: 386.77, by: 60, wrongBelow: 323.48, rewardPct: 10.0, riskPct: -8.0, rewardToRisk: 1.25, outcome: "reached", on: "2026-11-30" },
    event: { kind: "report", day: "2026-11-19", prevClose: 339.92, open: 355.81, high: 370, low: 350.52, close: 361.73, changePct: 6.4, volumeRatio: 2.8, spyPct: -2, session: 5 },
  },
  {
    id: "mu-2026-11-25-add", ticker: "MU", date: "2026-11-25", boughtOn: "2026-11-25", price: 566.75,
    move: "STAY_AWAY", market: "Nov 2026", playbook: null,
    why: "Adding to a leader 55% off its high, under falling 50- and 200-days. It paid; 0.4 counts it as the week's one bet, not a rule, and in 2022 the same add fell another 21% first.",
    ours: "The owner added 20 shares at $566.75; +35% since.",
    source: "0.4", link: "https://claude.ai/artifact/YNLKcBxts8NWcZHQ8r276x",
    survivorBias: false, extended: false, contested: true, frozenBy04: false,
    chart: { close: 601.25, vs50: -36.7, vs200: -27.0, offHigh: -54.8, fifty: "falling" },
    after: { d5: 34.7, d20: null, d60: null, d120: null, maxUp60: 36.7, maxDown60: 7.1, toDate: 34.7, spy20: null, sessionsSince: 5 },
    expectation: null,
  },
  {
    id: "eme-2026-11-25-stay-away", ticker: "EME", date: "2026-11-25", boughtOn: "2026-11-25", price: 628.72,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "COMPOUNDER_ACCUMULATION",
    why: "34% off its high, under a falling 50- and 200-day: the compounder buys a rising 50-day. Up 11% since: a stay-away that rose is still a stay-away.",
    ours: "The write-up said buy a first piece; no buy line was set.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 628.72, vs50: -10.7, vs200: -18.9, offHigh: -34.0, fifty: "falling" },
    after: { d5: 10.8, d20: null, d60: null, d120: null, maxUp60: 12.3, maxDown60: -0.3, toDate: 10.8, spy20: null, sessionsSince: 5 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 723.03, by: 250, wrongBelow: 534.41, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "open", on: null },
  },
  {
    id: "prax-2026-11-27-buy", ticker: "PRAX", date: "2026-11-27", boughtOn: "2026-11-27", price: 352.25,
    move: "BUY", market: "Nov 2026", playbook: "PRE_CATALYST",
    why: "A new high 30 days before its FDA date: the run-up buy, at half size.",
    ours: "Proposed 9 shares; waited 3 days; withdrawn.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 359.64, vs50: 22.3, vs200: 11.9, offHigh: -10.3, fifty: "falling" },
    after: { d5: null, d20: null, d60: null, d120: null, maxUp60: 16.0, maxDown60: 2.0, toDate: 11.7, spy20: null, sessionsSince: 4 },
    expectation: { playbook: "PRE_CATALYST", target: 422.7, by: 999, wrongBelow: 298.54, rewardPct: 20.0, riskPct: -15.2, rewardToRisk: 1.31, outcome: "open", on: null },
    event: { kind: "decision", date: "2026-12-27", what: "The FDA's decision date on its application, as the stock's thesis has it" },
  },
  {
    id: "vrt-2026-12-01-stay-away", ticker: "VRT", date: "2026-12-01", boughtOn: "2026-12-01", price: 202.65,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "COMPOUNDER_ACCUMULATION",
    why: "A leader 47% off its high, under falling averages: a bounce, not a buy. The run was right to pass.",
    ours: "The compounder run passed under the falling 50-day.",
    source: "0.1", link: "https://claude.ai/artifact/Tx517pJGqY4TBsAjGArvNk",
    survivorBias: false, extended: false, contested: false, frozenBy04: false,
    chart: { close: 202.65, vs50: -6.2, vs200: -25.1, offHigh: -46.7, fifty: "falling" },
    after: { d5: null, d20: null, d60: null, d120: null, maxUp60: 4.6, maxDown60: -2.7, toDate: 2.4, spy20: null, sessionsSince: 2 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 233.05, by: 250, wrongBelow: 172.25, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "open", on: null },
  },
  {
    id: "crwd-2026-12-03-gap", ticker: "CRWD", date: "2026-12-03", boughtOn: "2026-12-03", price: 260.75,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "COMPOUNDER_ACCUMULATION",
    why: "The compounder buys a quiet pullback, not a report gap; the drift playbook judges the report day at its close.",
    ours: "The compounder's quiet line fired at the open on a 9% report gap; a buy proposal waits.",
    source: "lead (g-gap-over-buy-line)", link: null,
    survivorBias: false, extended: true, contested: false, frozenBy04: false,
    chart: { close: 272.6, vs50: 6.7, vs200: 43.9, offHigh: -9.1, fifty: "falling" },
    after: { d5: null, d20: null, d60: null, d120: null, maxUp60: null, maxDown60: null, toDate: 4.5, spy20: null, sessionsSince: 0 },
    expectation: { playbook: "COMPOUNDER_ACCUMULATION", target: 299.86, by: 250, wrongBelow: 221.64, rewardPct: 15.0, riskPct: -15.0, rewardToRisk: 1.0, outcome: "open", on: null },
  },
  {
    id: "csco-2026-12-03-extended", ticker: "CSCO", date: "2026-12-03", boughtOn: "2026-12-03", price: 108.49,
    move: "STAY_AWAY", market: "Nov 2026", playbook: "BASE_BREAKOUT",
    why: "Bought extended: up 18% in 5 days, the floor 13–15% under the buy, and a breakout's usual room is about as far: reward about equals risk. Wait for a pullback toward $105, or buy a quarter.",
    ours: "Bought live at $108.49 (35 shares) on the episodic pivot playbook; $111 when the owner asked.",
    source: "lead (g-expectation)", link: null,
    survivorBias: false, extended: true, contested: false, frozenBy04: false,
    chart: { close: 109.78, vs50: 3.6, vs200: 4.9, offHigh: -16.8, fifty: "falling" },
    after: { d5: null, d20: null, d60: null, d120: null, maxUp60: null, maxDown60: null, toDate: 1.2, spy20: null, sessionsSince: 0 },
    expectation: { playbook: "BASE_BREAKOUT", target: 126.5, by: 40, wrongBelow: 94.61, rewardPct: 16.6, riskPct: -12.8, rewardToRisk: 1.3, outcome: "open", on: null },
  },
];
