/**
 * The who-belongs test a market replay runs for a playbook: its "What qualifies"
 * lines (`words.qualifies`, lib/agent/knowledge/setups.ts) that numbers can decide,
 * each tied to the line it decides by its index. A line with no check here is
 * judgment (a Writer's call) and the replay says it wasn't checked. A line
 * whose numbers aren't filed is neither passed nor failed: the stock has "no
 * numbers", counted apart (expert review 1.0a-7). Pure.
 */
import type { SetupId, Setup } from "@/lib/agent/knowledge/setups";
import { M3, reportDayOf, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";
import type { Quality } from "@/lib/market-data/business-quality";

// The numbers each check reads, as its playbook's own line writes them (a test holds each to the line's words:
// belongs.test.ts). The words are the home; these are the replay reading them.
const EP_GAP_MIN_PCT = 8;
const EP_GAP_MIN_VOLUME_RATIO = 3;
const PEAD_ENTRY_WINDOW: [number, number] = [1, 3];
const PEAD_REACTION_VOLUME_RATIO = 2;
const PEAD_MAX_RUN_PAST_GAP_PCT = 10;
const SELLOFF_LEADER_GAIN_PCT = 50;
const SELLOFF_HIGH_WITHIN_MONTHS = 6;
const SELLOFF_UNDER_HIGH_PCT = 20;
const SELLOFF_GROUP_FALL_PCT = 10;
const SELLOFF_MAX_TIMES_GROUP = 2.5;

/** Each check's numbers, for the test that holds them to the words of the line it decides. */
export const CHECK_NUMBERS: Partial<Record<SetupId, Array<{ need: number; numbers: number[] }>>> = {
  EPISODIC_PIVOT: [{ need: 1, numbers: [EP_GAP_MIN_PCT, EP_GAP_MIN_VOLUME_RATIO] }],
  PEAD: [
    { need: 0, numbers: PEAD_ENTRY_WINDOW },
    { need: 2, numbers: [PEAD_REACTION_VOLUME_RATIO] },
    { need: 3, numbers: [PEAD_MAX_RUN_PAST_GAP_PCT] },
  ],
  SECTOR_SELLOFF_LEADER: [
    { need: 0, numbers: [SELLOFF_LEADER_GAIN_PCT, SELLOFF_HIGH_WITHIN_MONTHS] },
    { need: 1, numbers: [SELLOFF_UNDER_HIGH_PCT] },
    { need: 2, numbers: [SELLOFF_GROUP_FALL_PCT, SELLOFF_MAX_TIMES_GROUP] },
  ],
};

/** What a check reads: the chart through the last completed session, and the filed statements' numbers as of that morning. */
export interface BelongsFacts {
  chart: PriceStructure;
  /** The completed sessions the chart was drawn from, oldest first; a check that needs them fails without them. */
  bars?: DailyBar[];
  /** Undefined when the playbook reads none; null when none are filed by that day. */
  quality?: Quality | null;
  /** The stock's group fund's completed sessions through the same day, oldest first; undefined when the replay has none. */
  fund?: DailyBar[];
  /** The first session that traded the stock's last report (read with reportDayOf); undefined when the replay has no report dates (g-case-events). */
  reportDay?: string;
  /** SPY's completed sessions through the same day, oldest first, for a line that reads the market's day. */
  spy?: DailyBar[];
  /** The date of the yes-or-no decision a regulator or the company set; undefined when the replay has none. */
  decisionDate?: string;
}

interface Check {
  /** The index of the line in the playbook's `words.qualifies` it decides. */
  need: number;
  /** The line's opening words, held to the setup's text by the tests. */
  says: string;
  pass: (f: BelongsFacts) => boolean;
  /** Whether the numbers the line reads are there at all; without them the line is unknown, not failed. Always there when absent. */
  known?: (f: BelongsFacts) => boolean;
  /** It reads a report day or a decision date, which only the case set carries: the whole-market replay has none. */
  event?: true;
}

/** A stock's who-belongs test on a morning: it passes, it fails a line, or a line's numbers aren't filed and none fails. */
export type Verdict = "passes" | "fails" | "no numbers";

/** Five fiscal years, as the compounder's lines say. */
const FIVE = 5;

/** The last leg: the last close over the lowest low of the last 3 months (63 sessions), as a %. */
export function legPct(bars: DailyBar[] | undefined): number | null {
  if (!bars || bars.length < M3) return null;
  const low = Math.min(...bars.slice(-M3).map((b) => b.low));
  return low > 0 ? (bars[bars.length - 1].close / low - 1) * 100 : null;
}

/**
 * The flag: sessions since the 20-day high (1 = it was the last session) and how far the
 * lowest low since then sits under it, as a % (the high over that low).
 */
export function flagPause(bars: DailyBar[] | undefined): { sessionsOff: number; depthPct: number } | null {
  if (!bars || bars.length < 20) return null;
  const last20 = bars.slice(-20);
  let k = 0;
  for (let j = 1; j < last20.length; j++) if (last20[j].high > last20[k].high) k = j;
  const low = Math.min(...last20.slice(k).map((b) => b.low));
  return { sessionsOff: last20.length - k, depthPct: (last20[k].high / low - 1) * 100 };
}

/** The report day, read where the app reads it (reportDayOf): the case's day is the session that traded it. */
const reportDay = (f: BelongsFacts) => (f.bars && f.reportDay ? reportDayOf(f.bars, { date: f.reportDay, hour: "bmo" }, f.spy) : null);

/** Sessions in a month, as the chart counts them. */
const MONTH = 21;

/**
 * The leader's fall: its 52-week closing high, how far it rose to it (from the lowest close before it the bars hold:
 * the chart's year, so a little short of a full year before a high months back), how far its lowest close since sits
 * under it, and how many sessions back the high was.
 */
export function leaderFall(bars: DailyBar[] | undefined): { gainPct: number; underPct: number; sessionsBack: number; highDate: string } | null {
  if (!bars || bars.length < 60) return null;
  const year = bars.slice(-252);
  let k = 0;
  for (let j = 1; j < year.length; j++) if (year[j].close >= year[k].close) k = j;
  const high = year[k].close;
  const before = bars.slice(0, bars.length - year.length + k + 1);
  const low = Math.min(...before.map((b) => b.close));
  const since = Math.min(...year.slice(k).map((b) => b.close));
  return { gainPct: (high / low - 1) * 100, underPct: (1 - since / high) * 100, sessionsBack: year.length - 1 - k, highDate: year[k].date };
}

/** The fund's deepest close under its own 52-week closing high (as far back as its bars go), on any day from `since`, as a %. */
export function fundFall(fund: DailyBar[], since: string): number | null {
  let peak = 0;
  let deepest: number | null = null;
  for (const b of fund.slice(-504)) {
    peak = Math.max(peak, b.close);
    if (b.date >= since && peak > 0) deepest = Math.max(deepest ?? 0, (1 - b.close / peak) * 100);
  }
  return deepest;
}

export const WHO_BELONGS: Partial<Record<SetupId, Check[]>> = {
  MA_PULLBACK: [
    { need: 0, says: "A long uptrend: the price above its 50-day average, the 50-day above the 150-day", pass: (f) => f.chart.trendTemplate?.pass === true },
    { need: 1, says: "Never a stock under a falling 200-day average", pass: (f) => !(f.chart.sma.d200?.slope === "FALLING" && f.chart.price < f.chart.sma.d200.value) },
  ],
  BASE_BREAKOUT: [{ need: 0, says: "A long uptrend: the price above its 50-day average, the 50-day above the 150-day", pass: (f) => f.chart.trendTemplate?.pass === true }],
  // Expert review 1.9a: every line but the report's, which no replay data holds.
  MOMENTUM_FLAG: [
    { need: 0, says: "Its last leg rose 30% or more", pass: (f) => (legPct(f.bars) ?? 0) >= 30 },
    { need: 1, says: "Above its 50- and 200-day averages", pass: (f) => f.chart.sma.d50 != null && f.chart.sma.d200 != null && f.chart.price > f.chart.sma.d50.value && f.chart.price > f.chart.sma.d200.value },
    {
      need: 2,
      says: "Paused at least 3 sessions off its 20-day high, and no more than 25% under it",
      pass: (f) => {
        const p = flagPause(f.bars);
        return p != null && p.sessionsOff >= 3 && p.depthPct <= 25;
      },
    },
    { need: 3, says: "An average daily range of 3", pass: (f) => (f.chart.adr20Pct ?? 0) >= 3 },
  ],
  // The chart's gaps are the last 10 sessions'.
  EPISODIC_PIVOT: [
    { need: 1, says: "A gap of 8% or more", pass: (f) => f.chart.gaps.some((g) => g.direction === "UP" && g.pct >= EP_GAP_MIN_PCT && (g.volumeRatio ?? 0) >= EP_GAP_MIN_VOLUME_RATIO) },
  ],
  // Expert review 1.15: every line but the news, which no replay data holds.
  SECTOR_SELLOFF_LEADER: [
    {
      need: 0,
      says: `Up ${SELLOFF_LEADER_GAIN_PCT}% or more in the year to its 52-week high`,
      pass: (f) => {
        const l = leaderFall(f.bars);
        return l != null && l.gainPct >= SELLOFF_LEADER_GAIN_PCT && l.sessionsBack >= 1 && l.sessionsBack <= SELLOFF_HIGH_WITHIN_MONTHS * MONTH;
      },
    },
    { need: 1, says: `${SELLOFF_UNDER_HIGH_PCT}% or more under that high`, pass: (f) => (leaderFall(f.bars)?.underPct ?? 0) >= SELLOFF_UNDER_HIGH_PCT },
    {
      need: 2,
      says: "Its group's fund",
      known: (f) => !!f.fund?.length,
      pass: (f) => {
        const l = leaderFall(f.bars);
        const g = l && f.fund ? fundFall(f.fund, l.highDate) : null;
        return l != null && g != null && g >= SELLOFF_GROUP_FALL_PCT && l.underPct <= SELLOFF_MAX_TIMES_GROUP * g;
      },
    },
    { need: 3, says: "Its 200-day average not falling", pass: (f) => f.chart.sma.d200 != null && f.chart.sma.d200.slope !== "FALLING" },
  ],
  // Expert review F3 (g-case-events): the report-day lines; the surprise and the guidance are the release's, which no replay data holds.
  PEAD: [
    {
      need: 0,
      says: "Reported 1 to 3 trading days ago",
      event: true,
      known: (f) => !!f.reportDay,
      pass: (f) => {
        const r = reportDay(f);
        return r != null && r.sessionsAgo + 1 >= PEAD_ENTRY_WINDOW[0] && r.sessionsAgo + 1 <= PEAD_ENTRY_WINDOW[1];
      },
    },
    {
      need: 2,
      says: "The report day",
      event: true,
      known: (f) => !!f.reportDay && !!f.spy?.length,
      pass: (f) => {
        const r = reportDay(f);
        return r != null && r.spyPct != null && r.pct > 0 && r.pct > r.spyPct && (r.volumeRatio ?? 0) >= PEAD_REACTION_VOLUME_RATIO;
      },
    },
    {
      need: 3,
      says: "Not already",
      event: true,
      known: (f) => !!f.reportDay,
      pass: (f) => {
        const r = reportDay(f);
        return r != null && f.chart.price < r.mid * (1 + PEAD_MAX_RUN_PAST_GAP_PCT / 100);
      },
    },
  ],
  // Expert review F3 (g-case-events): the decision's date; the vote, the runway and the size are the filings'.
  PRE_CATALYST: [
    {
      need: 0,
      says: "A yes-or-no decision on a date a regulator or the company has set",
      event: true,
      known: (f) => !!f.decisionDate,
      pass: (f) => !!f.decisionDate && !!f.bars?.length && f.decisionDate > f.bars[f.bars.length - 1].date,
    },
  ],
  // No year worked out of the filings, or a year's free cash flow or net income not filed, is "no numbers":
  // a compounder investor reads the annual report then, and doesn't call the business bad.
  COMPOUNDER_ACCUMULATION: [
    // The bar on its capital as filed, or, where goodwill and intangibles are most of that capital, on its tangible capital.
    {
      need: 0,
      says: "Return on capital",
      known: (f) => !!f.quality,
      pass: (f) => {
        const q = f.quality;
        if (!q || q.years.length < FIVE) return false;
        if (q.averageReturn >= 20 && q.lowestReturn >= 15) return true;
        return q.averageBoughtPct != null && q.averageBoughtPct > 50 && q.averageTangible != null && q.averageTangible >= 20 && q.lowestTangible != null && q.lowestTangible >= 15;
      },
    },
    {
      need: 1,
      says: "Free cash flow at least 80%",
      known: (f) => !!f.quality && f.quality.years.every((y) => y.freeCashFlow != null && y.netIncome != null),
      pass: (f) => !!f.quality && f.quality.years.length >= FIVE && f.quality.cashPct != null && f.quality.cashPct >= 80,
    },
    // "where the company reports one": no gross margin filed passes.
    { need: 2, says: "The latest gross margin", known: (f) => !!f.quality, pass: (f) => !!f.quality && (f.quality.marginUnderHigh == null || f.quality.marginUnderHigh <= 5) },
  ],
};

/** Whether the whole-market replay can run the playbook's test: some line of it reads no report day or decision date. */
export const wholeMarket = (id: SetupId) => (WHO_BELONGS[id] ?? []).some((c) => !c.event);

/** Whether the playbook's test reads the filed statements. */
export const readsQuality = (id: SetupId) => (WHO_BELONGS[id] ?? []).some((c) => c.says.startsWith("Return on capital"));

/** The setup's lines the replay checks, and the ones it leaves to judgment. */
export function belongsLines(setup: Setup): { checked: string[]; notChecked: string[] } {
  const checks = WHO_BELONGS[setup.id] ?? [];
  const checked = new Set(checks.map((c) => c.need));
  return {
    checked: setup.words.qualifies.filter((_, i) => checked.has(i)),
    notChecked: setup.words.qualifies.filter((_, i) => !checked.has(i)),
  };
}

/** The stock's test this morning: it fails when a line it has the numbers for fails, has "no numbers" when none fails but a line's numbers aren't filed. */
export function verdict(setup: Setup, f: BelongsFacts): Verdict {
  const checks = WHO_BELONGS[setup.id] ?? [];
  const known = checks.filter((c) => !c.known || c.known(f));
  if (!known.every((c) => c.pass(f))) return "fails";
  return known.length < checks.length ? "no numbers" : "passes";
}

/** Does the stock pass every checked line this morning. A stock with no numbers isn't watched: nothing says it belongs. */
export function belongs(setup: Setup, f: BelongsFacts): boolean {
  return verdict(setup, f) === "passes";
}
