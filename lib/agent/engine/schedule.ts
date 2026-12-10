/**
 * The schedule: every agent that runs on a clock, written down once
 * (docs/plans/AGENT_ENGINE.md, pass 2). The one scheduler
 * (lib/inngest/functions/agent-scheduler.ts) runs each agent that is on at
 * its time, once per traded book, once per enabled analyst, or once per
 * enabled analyst it feeds (a discovery agent, lib/agent/discovery/), through the
 * agent runner (runAgentAsRun, ./run.ts), which opens the run and keeps its
 * books. A new scheduled agent is a line here: no job and no save code of
 * its own. A scheduled agent's "when it runs" is read from its line
 * (whenItRuns), never kept a second time on its record.
 *
 * Client-safe: the Agents page reads it.
 */
import type { AgentId, AgentRecord } from "./types";

export interface ScheduledAgent {
  agent: AgentId;
  /**
   * When, in New York time, as a cron: minute, hour, day of the month, month, day of the week (0 Sunday).
   * Set the day of the month or the day of the week, never both: a cron with both runs on either one
   * ("30 18 1-7 * 1" is every Monday and also days 1 to 7), in Inngest as in standard cron.
   */
  cron: string;
  /**
   * One run per traded book, one per enabled analyst, or one per enabled
   * analyst it feeds: a discovery agent, whose switch (Off, Trial, On) and
   * analysts are the owner's (lib/agent/discovery/settings.ts). Every line
   * that runs per "feeds" is a discovery agent, run by the one discovery run.
   */
  per: "book" | "analyst" | "feeds";
  /** A day the market is closed runs nothing. */
  marketDaysOnly: boolean;
  on: boolean;
  /** The kickoff the schedule writes it, its message, when it writes one (after the date line every run opens with). */
  message?: string;
}

export const SCHEDULE: readonly ScheduledAgent[] = [
  { agent: "portfolio_manager", cron: "30 10 * * 4", per: "book", marketDaysOnly: true, on: true },
  // The look back: Fridays after the close, the desk's weekly review of what it did and what happened after.
  { agent: "look_back", cron: "0 17 * * 5", per: "book", marketDaysOnly: true, on: true },
  // Discovery agents: each runs only for the analysts the owner has it feed, while it is on Trial or On (its sheet on the Agents page).
  // Earnings winners: each trading evening, an hour after the 5:30 PM job builds the screen table (lib/inngest/functions/market-prices.ts).
  { agent: "discovery_earnings_winners", cron: "30 18 * * 1-5", per: "feeds", marketDaysOnly: true, on: true, message: "Work today's earnings reports for this analyst." },
  // Second review: Mondays at the same hour, the week's look back at the reports of the last few weeks that have pulled back to a rising average.
  { agent: "discovery_second_look", cron: "30 18 * * 1", per: "feeds", marketDaysOnly: true, on: true, message: "Take a second look at this analyst's recent earnings reports." },
  // Leaders: Fridays at the same hour, the week's list of the strongest stocks in a long uptrend near their highs.
  { agent: "discovery_leaders", cron: "30 18 * * 5", per: "feeds", marketDaysOnly: true, on: true, message: "Find this analyst's leaders this week." },
  // FDA dates: Mondays at the same hour, the week's read of the FDA decisions dated a little past where the run-up playbook starts buying.
  { agent: "discovery_fda_dates", cron: "30 18 * * 1", per: "feeds", marketDaysOnly: true, on: true, message: "Find the FDA decisions coming up for this analyst." },
  // Quality bench: the 1st of each month at the same hour, the month's refresh of the bench of quality businesses. It runs on a
  // closed day too, on the last close: a bench of businesses held for years doesn't turn on a day, and a 1st on a weekend or
  // New Year's Day would otherwise skip that month (four or five months a year).
  { agent: "discovery_quality_bench", cron: "30 18 1 * *", per: "feeds", marketDaysOnly: false, on: true, message: "Refresh this analyst's bench of quality businesses." },
];

/** A cron in New York time, as Inngest takes it. */
export const inNewYork = (cron: string) => `TZ=America/New_York ${cron}`;

/** The scheduler's triggers: each time an agent that is on runs, once. */
export function scheduleTriggers(schedule: readonly ScheduledAgent[] = SCHEDULE): Array<{ cron: string }> {
  return [...new Set(schedule.filter((s) => s.on).map((s) => inNewYork(s.cron)))].map((cron) => ({ cron }));
}

/** The agents due when a trigger fires: those that are on, at that time. */
export function dueAt(fired: string, schedule: readonly ScheduledAgent[] = SCHEDULE): ScheduledAgent[] {
  const bare = (c: string) => c.replace(/^TZ=\S+\s+/, "").trim();
  return schedule.filter((s) => s.on && bare(s.cron) === bare(fired));
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const inWords = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const range = (d: string) => {
  const [a, b] = d.split("-").map(Number);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
};

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** A schedule's cron in words: "Tuesday and Thursday at 10:00 AM ET", "The 1st of each month at 6:30 PM ET". Written for the shapes the schedule uses: one time, and every day, weekdays, a list or range of days of the week, or of days of the month. */
export function cronInWords(cron: string): string {
  const [minute, hour, dom, , dow] = cron.trim().split(/\s+/);
  const h = Number(hour);
  const time = `${h % 12 || 12}:${minute.padStart(2, "0")} ${h < 12 ? "AM" : "PM"} ET`;
  const listed = (field: string) => field.split(",").flatMap((d) => (d.includes("-") ? range(d) : [Number(d)]));
  const days =
    dom !== "*"
      ? `The ${inWords(listed(dom).map(ordinal))} of each month`
      : dow === "*"
        ? "Every day"
        : dow === "1-5"
          ? "Weekdays"
          : inWords(listed(dow).map((d) => DAYS[d % 7]));
  return `${days} at ${time}`;
}

/** When an agent runs: a scheduled agent's line in words, then its record's own (the event that starts it, or also starts it). */
export function whenItRuns(record: Pick<AgentRecord, "id" | "runsWhen">, schedule: readonly ScheduledAgent[] = SCHEDULE): string {
  const line = schedule.find((s) => s.agent === record.id);
  if (!line) return record.runsWhen ?? "";
  const per = line.per === "book" ? "traded book" : line.per === "feeds" ? "analyst it feeds, while it is on Trial or On" : "analyst";
  return `${cronInWords(line.cron)}, one run per ${per}.${line.on ? "" : " Off until you turn it on."}${record.runsWhen ? ` ${record.runsWhen}` : ""}`;
}
