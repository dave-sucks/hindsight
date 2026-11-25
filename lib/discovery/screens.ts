/**
 * screens.ts — deterministic candidate screens, one per setup family
 * (DAV-255, playbook Part D "Screen" lines).
 *
 * A screen takes what the vendors already give us — the earnings calendar
 * row and the chart (lib/market-data/price-structure) — and says, with the
 * numbers, whether a name is a candidate for that setup today. Pure: no
 * fetches, no clock beyond `now`. The tool (lib/agent/tools/run-screen.ts)
 * builds the pool, fetches the bars, and hands rows here.
 *
 * Every rejection is named, so the chat can say why a name that looked
 * interesting isn't a candidate ("a beat the market sold: −8.2% on the
 * reaction day"). Every pass carries a `screenRow` — the numbers that made
 * the cut, in one line — which goes in dispatch_thesis_research's brief.
 */

import type { DailyBar, PriceStructure } from "@/lib/market-data/price-structure";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";
import {
  BREAKOUT_VOLUME_RATIO,
  CHASE_LIMIT_PCT,
  EP_GAP_MIN_PCT,
  EP_GAP_MIN_VOLUME_RATIO,
  PEAD_ENTRY_WINDOW,
  PEAD_MAX_RUN_PAST_GAP_PCT,
  PEAD_MIN_SURPRISE_PCT,
  PEAD_REACTION_VOLUME_RATIO,
  PULLBACK_NEAR_SMA_PCT,
} from "@/lib/agent/knowledge/setups";

export type ScreenSetup = "PEAD" | "EPISODIC_PIVOT" | "MA_PULLBACK" | "BASE_BREAKOUT" | "MOMENTUM_FLAG";

export interface ScreenInput {
  ticker: string;
  /** The chart through the last completed session; null when bars failed. */
  structure: PriceStructure | null;
  /** The reported row, for the earnings setups. */
  report?: EarningsReport | null;
  /**
   * Trailing returns over 1, 3 and 6 months (lib/market-data/movers).
   * The momentum screen is about the run, not today's move, so it needs
   * them; every other screen ignores them (DAV-287).
   */
  trailing?: { move1m: number | null; move3m: number | null; move6m: number | null } | null;
  /** The finished daily bars the structure was read from, oldest first: the earnings screens read the reaction day off them. */
  bars?: DailyBar[];
  /** SPY's bars over the same sessions: the market's move on the reaction day. */
  spyBars?: DailyBar[] | null;
}

export interface ScreenRow {
  ticker: string;
  setup: ScreenSetup;
  /** Sort key — higher is a better candidate. */
  score: number;
  /** The numbers that made the cut, one line — the writer's seed. */
  screenRow: string;
}

export interface ScreenReject {
  ticker: string;
  setup: ScreenSetup;
  reason: string;
}

export interface ScreenResult {
  passed: ScreenRow[];
  rejected: ScreenReject[];
}

/** D2: "already moved 30–100%+ in 1–3 months". The bar for "has run". */
export const MOMENTUM_MIN_RUN_PCT = 30;
/** D2: the daily range a momentum trade needs to pay for its risk. */
export const MOMENTUM_MIN_ADR_PCT = 3;
/** Further above its rising average than this is extended, not resting. */
export const MOMENTUM_MAX_EXTENDED_PCT = 15;

const pct = (n: number, d = 1) => `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`;
const $ = (n: number) => `$${n.toFixed(2)}`;
const $m = (n: number) => `$${(n / 1e6).toFixed(1)}M`;

/** A reaction is read from a finished trading day: the move from the prior close to its close. */
export const PEAD_MIN_REACTION_PCT = 3;
/** Where the reaction day closed in its own range, 0 the low and 1 the high: buyers held it in the top half. */
export const PEAD_MIN_CLOSE_IN_RANGE = 0.5;
/** A stock the analysts can trade: at least this price, and this much traded a day over 50 days. */
export const MIN_PRICE = 5;
export const MIN_DOLLAR_VOLUME = 5_000_000;
/** An EPS estimate this close to zero makes any result look like a huge beat (+1,213% on 2026-11-16). */
export const MIN_EPS_ESTIMATE = 0.02;

export interface ReactionDay {
  date: string;
  /** Sessions finished after it: 0 when the reaction day is the last finished session. */
  sessionsSince: number;
  /** Close against the prior close, %. */
  move: number;
  /** The S&P (SPY) the same day, %, when its bars are there. */
  spyMove: number | null;
  /** Volume against the 20 sessions before it. */
  volumeRatio: number | null;
  /** Where it closed in its own range: 0 the low, 1 the high. */
  closeInRange: number;
  low: number;
  mid: number;
  high: number;
}

/**
 * The market's answer to a report: the first finished session that traded on
 * the news. A report before the open (or during the day) is answered that
 * day; one after the close, the next session. Null when that session hasn't
 * finished yet: a reaction is never read from the middle of a day.
 */
export function reactionDay(bars: DailyBar[], report: Pick<EarningsReport, "reportDate" | "hour">, spyBars?: DailyBar[] | null): ReactionDay | null {
  let i = bars.findIndex((b) => b.date >= report.reportDate);
  if (i < 0) return null;
  if (report.hour === "amc" && bars[i].date === report.reportDate) i += 1;
  if (i >= bars.length || i < 1) return null;
  const b = bars[i];
  const prior = bars[i - 1].close;
  const before = bars.slice(Math.max(0, i - 20), i).map((x) => x.volume);
  const avg = before.length >= 10 ? before.reduce((a, v) => a + v, 0) / before.length : null;
  const s = spyBars?.findIndex((x) => x.date === b.date) ?? -1;
  const spyMove = spyBars && s > 0 ? ((spyBars[s].close - spyBars[s - 1].close) / spyBars[s - 1].close) * 100 : null;
  const span = b.high - b.low;
  return {
    date: b.date,
    sessionsSince: bars.length - 1 - i,
    move: ((b.close - prior) / prior) * 100,
    spyMove,
    volumeRatio: avg && avg > 0 ? b.volume / avg : null,
    closeInRange: span > 0 ? (b.close - b.low) / span : 0.5,
    low: b.low,
    mid: (b.high + b.low) / 2,
    high: b.high,
  };
}

/** A price and a turnover the analysts can trade, or why not. Null when it can. */
function untradeable(s: PriceStructure): string | null {
  if (s.price < MIN_PRICE) return `price ${$(s.price)} is under $${MIN_PRICE}`;
  const dv = s.volume.avgDollarVolume50;
  if (dv != null && dv < MIN_DOLLAR_VOLUME) return `trades ${$m(dv)} a day, under the ${$m(MIN_DOLLAR_VOLUME)} a stock needs to be traded in size`;
  return null;
}

/** The report's numbers, or why they don't make a beat. */
function beatProblem(rep: EarningsReport | null | undefined): string | null {
  if (!rep || rep.epsActual == null) return "no reported figures";
  if (rep.epsEstimate == null || rep.surprisePct == null) return "no EPS estimate, so no surprise to measure";
  if (Math.abs(rep.epsEstimate) < MIN_EPS_ESTIMATE) return `the EPS estimate was ${$(rep.epsEstimate)}, too close to zero to measure a surprise against`;
  if (rep.surprisePct < PEAD_MIN_SURPRISE_PCT) return `EPS surprise ${pct(rep.surprisePct)} is under the ${PEAD_MIN_SURPRISE_PCT}% bar`;
  if (rep.revenueActual != null && rep.revenueEstimate != null && rep.revenueEstimate > 0 && rep.revenueActual < rep.revenueEstimate)
    return "revenue missed — an EPS beat on a revenue miss is cost, not demand";
  return null;
}

/** Whether the reaction day says buyers believed the report, or why not. */
function reactionProblem(re: ReactionDay): string | null {
  const vol = re.volumeRatio != null ? ` on ${re.volumeRatio.toFixed(1)}× volume` : "";
  if (re.move < 0) return `a beat the market sold: closed ${pct(re.move)} on ${re.date}${vol}`;
  if (re.move < PEAD_MIN_REACTION_PCT) return `a quiet reaction: ${pct(re.move)} on ${re.date}${vol}, under the ${PEAD_MIN_REACTION_PCT}% that says buyers believed it`;
  if (re.volumeRatio == null || re.volumeRatio < PEAD_REACTION_VOLUME_RATIO)
    return `reaction-day volume ${re.volumeRatio?.toFixed(1) ?? "?"}× is under the ${PEAD_REACTION_VOLUME_RATIO}× bar`;
  if (re.closeInRange < PEAD_MIN_CLOSE_IN_RANGE)
    return `closed in the lower half of the reaction day's range (${$(re.low)}–${$(re.high)}) — buyers didn't hold the move`;
  return null;
}

const revenueText = (rep: EarningsReport) =>
  rep.revenueActual != null && rep.revenueEstimate != null && rep.revenueEstimate > 0
    ? `revenue ${pct(((rep.revenueActual - rep.revenueEstimate) / rep.revenueEstimate) * 100)}`
    : "revenue: no estimate";
const whenText = (rep: EarningsReport) => (rep.hour === "amc" ? " after the close" : rep.hour === "bmo" ? " before the open" : "");
const reactionText = (re: ReactionDay) =>
  `reaction ${re.date}: ${pct(re.move)}${re.spyMove != null ? ` (S&P ${pct(re.spyMove)})` : ""} on ${re.volumeRatio?.toFixed(1) ?? "?"}× volume, closed ${Math.round(re.closeInRange * 100)}% up its range (low ${$(re.low)}, mid ${$(re.mid)}, high ${$(re.high)})`;

/**
 * D4 — a clean beat the market believed, inside the entry window. Read from
 * the reaction day's close, not an opening gap: TGT opened +0.9% and closed
 * +4.0% on 3.1× volume (2026-11-18), and a report the market sold or ignored
 * is not this playbook's signal.
 */
export function screenPead(rows: ScreenInput[]): ScreenResult {
  const passed: ScreenRow[] = [];
  const rejected: ScreenReject[] = [];
  for (const r of rows) {
    const setup = "PEAD" as const;
    const no = (reason: string) => rejected.push({ ticker: r.ticker, setup, reason });
    const rep = r.report;
    const beat = beatProblem(rep);
    if (beat || !rep) {
      no(beat ?? "no reported figures");
      continue;
    }
    const s = r.structure;
    if (!s || !r.bars?.length) {
      no("no chart");
      continue;
    }
    const cant = untradeable(s);
    if (cant) {
      no(cant);
      continue;
    }
    const re = reactionDay(r.bars, rep, r.spyBars);
    if (!re) {
      no(`reported ${rep.reportDate}${whenText(rep)}: its reaction day hasn't finished, so look again after the close`);
      continue;
    }
    const day = re.sessionsSince + 1;
    if (day > PEAD_ENTRY_WINDOW[1]) {
      no(`reacted on ${re.date}, ${re.sessionsSince} sessions ago — the drift entry is days ${PEAD_ENTRY_WINDOW[0]}–${PEAD_ENTRY_WINDOW[1]}`);
      continue;
    }
    const weak = reactionProblem(re);
    if (weak) {
      no(weak);
      continue;
    }
    if (re.sessionsSince > 0 && s.price < re.mid) {
      no(`the reaction didn't hold: ${$(s.price)} is under the reaction day's middle ${$(re.mid)}`);
      continue;
    }
    const runPast = ((s.price - re.high) / re.high) * 100;
    if (runPast > PEAD_MAX_RUN_PAST_GAP_PCT) {
      no(`already ${pct(runPast)} past the reaction day's high — most of the edge is gone`);
      continue;
    }
    const parts = [
      `reported ${rep.reportDate}${whenText(rep)}`,
      `EPS ${pct(rep.surprisePct ?? 0)} vs the street`,
      revenueText(rep),
      reactionText(re),
      `day ${day} of ${PEAD_ENTRY_WINDOW[1]}`,
      `price ${$(s.price)}`,
      s.atr14 ? `ATR ${$(s.atr14.dollars)}` : null,
    ].filter(Boolean);
    passed.push({ ticker: r.ticker, setup, score: (re.move - (re.spyMove ?? 0)) * Math.min(re.volumeRatio ?? 0, 10), screenRow: parts.join("; ") });
  }
  passed.sort((a, b) => b.score - a.score);
  return { passed, rejected };
}

/**
 * D5 after a report: the second chance. A stock whose report the market
 * believed (the reaction passed) and that has since come back to a rising
 * 20- or 50-day on light volume, still above the reaction day's low.
 */
export function screenSecondChance(rows: ScreenInput[]): ScreenResult {
  const rejected: ScreenReject[] = [];
  const believed: ScreenInput[] = [];
  const reactions = new Map<string, ReactionDay>();
  for (const r of rows) {
    const no = (reason: string) => rejected.push({ ticker: r.ticker, setup: "MA_PULLBACK", reason });
    const beat = beatProblem(r.report);
    if (beat || !r.report) {
      no(beat ?? "no reported figures");
      continue;
    }
    if (!r.structure || !r.bars?.length) {
      no("no chart");
      continue;
    }
    const cant = untradeable(r.structure);
    if (cant) {
      no(cant);
      continue;
    }
    const re = reactionDay(r.bars, r.report, r.spyBars);
    if (!re) {
      no("its reaction day hasn't finished");
      continue;
    }
    const weak = reactionProblem(re);
    if (weak) {
      no(weak);
      continue;
    }
    if (re.sessionsSince < PEAD_ENTRY_WINDOW[1]) {
      no(`still inside the drift entry (day ${re.sessionsSince + 1}): that is the PEAD screen's stock`);
      continue;
    }
    if (r.structure.price < re.low) {
      no(`back under the reaction day's low ${$(re.low)}: the market has taken the report back`);
      continue;
    }
    believed.push(r);
    reactions.set(r.ticker, re);
  }
  const pull = screenPullback(believed);
  const passed = pull.passed.map((p) => {
    const r = rows.find((x) => x.ticker === p.ticker)!;
    const re = reactions.get(p.ticker)!;
    return { ...p, screenRow: `reported ${r.report!.reportDate}; EPS ${pct(r.report!.surprisePct ?? 0)}; ${reactionText(re)}, ${re.sessionsSince} sessions ago; now ${p.screenRow}` };
  });
  return { passed, rejected: [...rejected, ...pull.rejected] };
}

/** D3 — a neglected stock gaps 8%+ on 3×+ volume on real news. */
export function screenEpisodicPivot(rows: ScreenInput[]): ScreenResult {
  const passed: ScreenRow[] = [];
  const rejected: ScreenReject[] = [];
  for (const r of rows) {
    const setup = "EPISODIC_PIVOT" as const;
    const s = r.structure;
    if (!s) {
      rejected.push({ ticker: r.ticker, setup, reason: "no chart" });
      continue;
    }
    const cant = untradeable(s);
    if (cant) {
      rejected.push({ ticker: r.ticker, setup, reason: cant });
      continue;
    }
    const gap = s.gaps.find((g) => g.direction === "UP");
    if (!gap) {
      rejected.push({ ticker: r.ticker, setup, reason: "no gap up in the last 10 sessions" });
      continue;
    }
    if (gap.pct < EP_GAP_MIN_PCT) {
      rejected.push({ ticker: r.ticker, setup, reason: `gap ${pct(gap.pct)} is under the ${EP_GAP_MIN_PCT}% bar` });
      continue;
    }
    if (gap.volumeRatio == null || gap.volumeRatio < EP_GAP_MIN_VOLUME_RATIO) {
      rejected.push({ ticker: r.ticker, setup, reason: `gap-day volume ${gap.volumeRatio?.toFixed(1) ?? "?"}× is under the ${EP_GAP_MIN_VOLUME_RATIO}× bar` });
      continue;
    }
    const m3 = s.relativeStrength.vsSpy?.m3;
    if (m3 != null && m3 > 30) {
      rejected.push({ ticker: r.ticker, setup, reason: `already ran: ${pct(m3)} vs SPY over 3 months — not neglected` });
      continue;
    }
    if (s.price < gap.mid) {
      rejected.push({ ticker: r.ticker, setup, reason: `the gap didn't hold: ${$(s.price)} is under the gap-day midpoint ${$(gap.mid)}` });
      continue;
    }
    passed.push({
      ticker: r.ticker,
      setup,
      score: gap.pct * (gap.volumeRatio ?? 1),
      screenRow: `gapped ${pct(gap.pct)} on ${gap.date} on ${gap.volumeRatio.toFixed(1)}× volume; gap-day low ${$(gap.low)}, mid ${$(gap.mid)}, high ${$(gap.high)}; price ${$(s.price)}${s.atr14 ? `; ATR ${$(s.atr14.dollars)}` : ""}`,
    });
  }
  passed.sort((a, b) => b.score - a.score);
  return { passed, rejected };
}

/** D5 — a confirmed uptrend pulled back to its rising 20- or 50-day on light volume. */
export function screenPullback(rows: ScreenInput[]): ScreenResult {
  const passed: ScreenRow[] = [];
  const rejected: ScreenReject[] = [];
  const near = PULLBACK_NEAR_SMA_PCT + 1; // within 3%: the screen is looser than the arm (D5 "within 2–3%")
  for (const r of rows) {
    const setup = "MA_PULLBACK" as const;
    const s = r.structure;
    if (!s) {
      rejected.push({ ticker: r.ticker, setup, reason: "no chart" });
      continue;
    }
    if (s.verdict !== "UPTREND" && s.verdict !== "PULLBACK_IN_UPTREND") {
      rejected.push({ ticker: r.ticker, setup, reason: `not in an uptrend (${s.verdict ?? "unknown"})` });
      continue;
    }
    const m3 = s.relativeStrength.vsSpy?.m3;
    if (m3 != null && m3 <= 0) {
      rejected.push({ ticker: r.ticker, setup, reason: `lagging SPY over 3 months (${pct(m3)})` });
      continue;
    }
    const candidates = [
      ["20-day", s.sma.d20],
      ["50-day", s.sma.d50],
    ] as const;
    const touched = candidates.find(([, m]) => m && m.slope === "RISING" && Math.abs(m.pctFromPrice) <= near);
    if (!touched) {
      const d20 = s.sma.d20 ? `${pct(s.sma.d20.pctFromPrice)} from the 20-day` : "no 20-day";
      const d50 = s.sma.d50 ? `${pct(s.sma.d50.pctFromPrice)} from the 50-day` : "no 50-day";
      rejected.push({ ticker: r.ticker, setup, reason: `not within ${near}% of a rising average (${d20}, ${d50})` });
      continue;
    }
    if (s.volume.lastVsAvg20 != null && s.volume.lastVsAvg20 > 1.5) {
      rejected.push({ ticker: r.ticker, setup, reason: `the pullback came on ${s.volume.lastVsAvg20.toFixed(1)}× volume — distribution, not a healthy dip` });
      continue;
    }
    const [label, m] = touched;
    const tt = s.trendTemplate ? `${s.trendTemplate.passed}/${s.trendTemplate.of}` : "?";
    passed.push({
      ticker: r.ticker,
      setup,
      score: (m3 ?? 0) + (s.trendTemplate?.passed ?? 0),
      screenRow: `${pct(m!.pctFromPrice)} from the rising ${label} ${$(m!.value)}; Trend Template ${tt}; vs SPY 3M ${m3 != null ? pct(m3) : "?"}; last session ${s.volume.lastVsAvg20?.toFixed(2) ?? "?"}× volume; price ${$(s.price)}${s.atr14 ? `; ATR ${$(s.atr14.dollars)}` : ""}`,
    });
  }
  passed.sort((a, b) => b.score - a.score);
  return { passed, rejected };
}

/** D1 — a Stage 2 stock in a tight base under a clear pivot, volume drying up. */
export function screenBaseBreakout(rows: ScreenInput[]): ScreenResult {
  const passed: ScreenRow[] = [];
  const rejected: ScreenReject[] = [];
  for (const r of rows) {
    const setup = "BASE_BREAKOUT" as const;
    const s = r.structure;
    if (!s) {
      rejected.push({ ticker: r.ticker, setup, reason: "no chart" });
      continue;
    }
    if (!s.trendTemplate || s.trendTemplate.passed < s.trendTemplate.of - 1) {
      rejected.push({ ticker: r.ticker, setup, reason: `Trend Template ${s.trendTemplate ? `${s.trendTemplate.passed}/${s.trendTemplate.of}` : "unreadable"}` });
      continue;
    }
    if (!s.base) {
      rejected.push({ ticker: r.ticker, setup, reason: "no base (no sideways stretch of 20+ sessions inside a 15% range)" });
      continue;
    }
    if (s.base.lastContractionPct > 8) {
      rejected.push({ ticker: r.ticker, setup, reason: `last contraction ${s.base.lastContractionPct.toFixed(1)}% — not tight yet (≤ 8%)` });
      continue;
    }
    const distToPivot = ((s.base.pivot - s.price) / s.price) * 100;
    if (s.base.brokenOut && -distToPivot > CHASE_LIMIT_PCT) {
      rejected.push({ ticker: r.ticker, setup, reason: `already ${pct(-distToPivot)} past the pivot ${$(s.base.pivot)} — past the chase limit` });
      continue;
    }
    if (s.volume.lastVsAvg20 != null && s.volume.lastVsAvg20 > BREAKOUT_VOLUME_RATIO && !s.base.brokenOut) {
      rejected.push({ ticker: r.ticker, setup, reason: `volume ${s.volume.lastVsAvg20.toFixed(1)}× inside the base — not drying up` });
      continue;
    }
    passed.push({
      ticker: r.ticker,
      setup,
      score: 100 - Math.abs(distToPivot) - s.base.lastContractionPct,
      screenRow: `base ${s.base.lengthBars} sessions, ${s.base.depthPct.toFixed(1)}% deep, last contraction ${s.base.lastContractionPct.toFixed(1)}%; pivot ${$(s.base.pivot)} (${pct(distToPivot)} away${s.base.brokenOut ? ", broken out" : ""}); base low ${$(s.base.low)}; Trend Template ${s.trendTemplate.passed}/${s.trendTemplate.of}; price ${$(s.price)}${s.atr14 ? `; ATR ${$(s.atr14.dollars)}` : ""}`,
    });
  }
  passed.sort((a, b) => b.score - a.score);
  return { passed, rejected };
}

/**
 * D2 — a momentum leader resting. The stock has already run (that is the
 * point: it is a leader), its daily range is wide enough to pay for the
 * risk, and it is pulling back in an orderly way against a rising short
 * average rather than breaking down.
 *
 * The one screen that is about the run rather than today's move: a stock up
 * 200% over a month that is quiet today is invisible to every other pool we
 * have (DAV-287). It is only as good as the universe it is handed — today's
 * movers miss the quiet climbers, and the ranked universe is the Signals
 * lane's half of this ticket.
 */
export function screenMomentum(rows: ScreenInput[]): ScreenResult {
  const passed: ScreenRow[] = [];
  const rejected: ScreenReject[] = [];
  for (const r of rows) {
    const setup = "MOMENTUM_FLAG" as const;
    const s = r.structure;
    if (!s) {
      rejected.push({ ticker: r.ticker, setup, reason: "no chart" });
      continue;
    }
    const run1m = r.trailing?.move1m ?? null;
    const run3m = r.trailing?.move3m ?? null;
    const best = Math.max(run1m ?? -Infinity, run3m ?? -Infinity);
    if (!Number.isFinite(best)) {
      rejected.push({ ticker: r.ticker, setup, reason: "no 1- or 3-month return to rank on" });
      continue;
    }
    if (best < MOMENTUM_MIN_RUN_PCT) {
      rejected.push({
        ticker: r.ticker,
        setup,
        reason: `hasn't run: ${run1m != null ? `1M ${pct(run1m)}` : "1M ?"}, ${run3m != null ? `3M ${pct(run3m)}` : "3M ?"} — under the ${MOMENTUM_MIN_RUN_PCT}% bar`,
      });
      continue;
    }
    // A leader that is already broken is not a flag. The six-month number
    // is the shell test: AEMD was +374% on the day and −38% over six months.
    const run6m = r.trailing?.move6m ?? null;
    if (run6m != null && run6m <= 0) {
      rejected.push({ ticker: r.ticker, setup, reason: `up on the month but ${pct(run6m)} over six — a bounce in a downtrend, not a leader` });
      continue;
    }
    if (s.verdict !== "UPTREND" && s.verdict !== "PULLBACK_IN_UPTREND") {
      rejected.push({ ticker: r.ticker, setup, reason: `not in an uptrend (${s.verdict ?? "unknown"})` });
      continue;
    }
    const adr = s.adr20Pct;
    if (adr == null || adr < MOMENTUM_MIN_ADR_PCT) {
      rejected.push({ ticker: r.ticker, setup, reason: `daily range ${adr != null ? `${adr.toFixed(1)}%` : "unknown"} — under the ${MOMENTUM_MIN_ADR_PCT}% a momentum trade needs to pay for its risk` });
      continue;
    }
    // Resting against a rising short average is the flag. Far above it is
    // extended — the chase rule would refuse the buy anyway.
    const short = [
      ["10-day", s.sma.d20],
      ["20-day", s.sma.d20],
      ["50-day", s.sma.d50],
    ] as const;
    const riding = short.find(([, m]) => m && m.slope === "RISING" && m.pctFromPrice <= MOMENTUM_MAX_EXTENDED_PCT);
    if (!riding) {
      const d20 = s.sma.d20 ? `${pct(s.sma.d20.pctFromPrice)} from the 20-day` : "no 20-day";
      rejected.push({ ticker: r.ticker, setup, reason: `extended or not riding a rising average (${d20})` });
      continue;
    }
    const [label, m] = riding;
    const tt = s.trendTemplate ? `${s.trendTemplate.passed}/${s.trendTemplate.of}` : "?";
    passed.push({
      ticker: r.ticker,
      setup,
      score: best,
      screenRow:
        `up ${run1m != null ? pct(run1m) : "?"} over 1M, ${run3m != null ? pct(run3m) : "?"} over 3M` +
        `${run6m != null ? `, ${pct(run6m)} over 6M` : ""}; ` +
        `daily range ${adr.toFixed(1)}%; ${pct(m!.pctFromPrice)} from the rising ${label} ${$(m!.value)}; ` +
        `Trend Template ${tt}; price ${$(s.price)}${s.atr14 ? `; ATR ${$(s.atr14.dollars)}` : ""}`,
    });
  }
  passed.sort((a, b) => b.score - a.score);
  return { passed, rejected };
}

export function runScreen(setup: ScreenSetup, rows: ScreenInput[]): ScreenResult {
  switch (setup) {
    case "PEAD":
      return screenPead(rows);
    case "EPISODIC_PIVOT":
      return screenEpisodicPivot(rows);
    case "MA_PULLBACK":
      return screenPullback(rows);
    case "BASE_BREAKOUT":
      return screenBaseBreakout(rows);
    case "MOMENTUM_FLAG":
      return screenMomentum(rows);
  }
}
