/**
 * The one scheduler: its triggers are the times of the agents that are on,
 * and when one fires it runs each agent due then, once per book, analyst,
 * or analyst a discovery agent feeds while the owner has it on Trial or On,
 * through the runner. Through the job's own handler; the runner, the
 * database and the books are stood in for.
 */
import type { AgentToRun, RunFor } from "@/lib/agent/engine/run";
import type { ScheduledAgent } from "@/lib/agent/engine/schedule";
import type { AgentId } from "@/lib/agent/engine/types";

type Handler = (ctx: { event: { data: { cron?: string }; ts?: number }; step: { run: (name: string, fn: () => unknown) => Promise<unknown> } }) => Promise<unknown>;

const agentOf = (id: string): AgentToRun => ({ record: { id } as AgentToRun["record"], mode: id.toUpperCase(), args: () => Promise.reject(new Error("not run")) });

type Setting = { accountId: string; agent: string; mode: "OFF" | "TRIAL" | "ON"; sendsPerRun: number; analystIds: string[] };

const ANALYSTS = [
  { id: "analyst_a", userId: "user_1", accountId: "acct_1", tradingEnvironment: "PAPER", enabled: true },
  { id: "analyst_b", userId: "user_1", accountId: "acct_1", tradingEnvironment: "LIVE", enabled: true },
  { id: "analyst_paused", userId: "user_1", accountId: "acct_1", tradingEnvironment: "PAPER", enabled: false },
  { id: "analyst_c", userId: "user_2", accountId: "acct_2", tradingEnvironment: "PAPER", enabled: true },
];

async function load(schedule: ScheduledAgent[], opts: { tradingDay?: boolean; standIns?: boolean; settings?: Setting[] } = {}) {
  const runs: Array<{ agent: string; target: RunFor; message?: string | null }> = [];
  const steps: string[] = [];
  let handler: Handler | null = null;
  let triggers: unknown = null;
  let scheduled: Partial<Record<AgentId, AgentToRun>> = {};
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: (_c: unknown, t: unknown, h: Handler) => ((triggers = t), (handler = h), {}) } }));
    jest.doMock("@/lib/agent/engine/schedule", () => {
      const real = jest.requireActual("@/lib/agent/engine/schedule");
      return { ...real, SCHEDULE: schedule, scheduleTriggers: () => real.scheduleTriggers(schedule), dueAt: (at: Date) => real.dueAt(at, schedule) };
    });
    jest.doMock("@/lib/agent/engine/run", () => ({
      runAgentAsRun: async (agent: AgentToRun, target: RunFor, message?: string | null) => (
        runs.push({ agent: agent.record.id, target, ...(message ? { message } : {}) }), { runId: `run_${runs.length}`, status: "COMPLETE" }
      ),
    }));
    jest.doMock("@/lib/prisma", () => ({
      prisma: {
        agentConfig: {
          findMany: async ({ where }: { where: { enabled: boolean; accountId?: string; id?: { in: string[] } } }) =>
            ANALYSTS.filter((a) => a.enabled === where.enabled && (!where.accountId || a.accountId === where.accountId) && (!where.id || where.id.in.includes(a.id))),
        },
        discoveryAgentSetting: {
          findMany: async ({ where }: { where: { agent: string; mode: { not: string } } }) => (opts.settings ?? []).filter((r) => r.agent === where.agent && r.mode !== where.mode.not),
        },
      },
    }));
    jest.doMock("@/lib/inngest/functions/market-reviewer", () => ({
      tradedBooks: async () => [
        { accountId: "acct_1", environment: "PAPER" },
        { accountId: "acct_1", environment: "LIVE" },
        { accountId: "acct_orphan", environment: "PAPER" },
      ],
    }));
    jest.doMock("@/lib/auth/account", () => ({ getOwnerUserId: async (a: string) => (a === "acct_orphan" ? null : "user_1") }));
    jest.doMock("@/lib/market-hours", () => ({ isTradingDay: () => opts.tradingDay ?? true }));
    jest.doMock("@/lib/agent/portfolio-manager/run", () => ({ PORTFOLIO_MANAGER_RUN: agentOf("portfolio_manager"), accountAgentRun: (r: { id: AgentId }) => agentOf(r.id) }));
    jest.doMock("@/lib/agent/discovery/run", () => ({ DISCOVERY_RUNS: { discovery_earnings_winners: agentOf("discovery_earnings_winners"), discovery_second_look: agentOf("discovery_second_look"), discovery_leaders: agentOf("discovery_leaders"), discovery_fda_dates: agentOf("discovery_fda_dates"), discovery_quality_bench: agentOf("discovery_quality_bench"), discovery_fundamental_acceleration: agentOf("discovery_fundamental_acceleration") } }));
    const mod = await import("./agent-scheduler");
    scheduled = mod.SCHEDULED_RUNS;
    // Each line's agent, stood in, unless the test is of the real list.
    if (opts.standIns !== false) for (const line of schedule) mod.SCHEDULED_RUNS[line.agent] = agentOf(line.agent);
  });
  jest.spyOn(console, "log").mockImplementation(() => {});
  // Inngest hands the scheduler one cron for its crons on the same minute, and the moment it fired.
  const fire = (at: string, cron = "TZ=America/New_York 0 10 * * 2,4") =>
    handler!({ event: { data: { cron }, ...(at ? { ts: new Date(at).getTime() } : {}) }, step: { run: async (n, fn) => (steps.push(n), fn()) } });
  return { runs, steps, triggers, fire, scheduled };
}

afterEach(() => jest.restoreAllMocks());

const PM: ScheduledAgent = { agent: "portfolio_manager", cron: "0 10 * * 2,4", per: "book", marketDaysOnly: true, on: true };
// A per-analyst agent that runs on a closed market too, stood in by an agent id the schedule doesn't use.
const SCOUT: ScheduledAgent = { agent: "morning_run", cron: "0 10 * * 2,4", per: "analyst", marketDaysOnly: false, on: true };
const OFF: ScheduledAgent = { agent: "morning_run", cron: "30 9 * * 0", per: "analyst", marketDaysOnly: false, on: false };
const TUESDAY_10_AM = "2026-12-15T10:00:00-05:00";

it("is triggered at each time an agent that is on runs, once, in New York, and by an account's market trigger", async () => {
  const { triggers } = await load([PM, SCOUT, OFF]);
  expect(triggers).toEqual([{ cron: "TZ=America/New_York 0 10 * * 2,4" }, { event: "app/market.trigger.fired" }]);
});

it("runs each agent due once per traded book with an owner, or per enabled analyst in its own book", async () => {
  const { runs, fire } = await load([PM, SCOUT, OFF]);
  await fire(TUESDAY_10_AM);
  expect(runs).toEqual([
    { agent: "portfolio_manager", target: { accountId: "acct_1", environment: "PAPER", userId: "user_1" } },
    { agent: "portfolio_manager", target: { accountId: "acct_1", environment: "LIVE", userId: "user_1" } },
    { agent: "morning_run", target: { accountId: "acct_1", environment: "PAPER", userId: "user_1", analystId: "analyst_a" } },
    { agent: "morning_run", target: { accountId: "acct_1", environment: "LIVE", userId: "user_1", analystId: "analyst_b" } },
    { agent: "morning_run", target: { accountId: "acct_2", environment: "PAPER", userId: "user_2", analystId: "analyst_c" } },
  ]);
});

it("hands each run its line's kickoff, when the line writes one", async () => {
  const { runs, fire } = await load([{ ...SCOUT, message: "Find this analyst's next stocks." }]);
  await fire(TUESDAY_10_AM);
  expect(runs.map((r) => r.message)).toEqual(Array(3).fill("Find this analyst's next stocks."));
});

it("runs nothing that is off, or at another time", async () => {
  const { runs, fire } = await load([PM, OFF]);
  await fire("2026-12-13T09:30:00-05:00", "TZ=America/New_York 30 9 * * 0");
  await fire("2026-12-15T11:00:00-05:00", "TZ=America/New_York 0 11 * * 2");
  await fire("2026-12-16T10:00:00-05:00");
  expect(runs).toEqual([]);
});

describe("agents on the same minute: Inngest runs the scheduler once and hands it one of their crons", () => {
  const MONDAYS: ScheduledAgent = { agent: "discovery_second_look", cron: "30 18 * * 1", per: "book", marketDaysOnly: true, on: true };
  const FRIDAYS: ScheduledAgent = { agent: "discovery_leaders", cron: "30 18 * * 5", per: "book", marketDaysOnly: true, on: true };

  it("runs two agents on the same minute each on its own weekday", async () => {
    const { runs, fire } = await load([MONDAYS, FRIDAYS]);
    await fire("2026-12-14T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1");
    expect(runs.map((r) => r.agent)).toEqual(["discovery_second_look", "discovery_second_look"]);
    runs.length = 0;
    await fire("2026-12-18T18:30:00-05:00", "TZ=America/New_York 30 18 * * 5");
    expect(runs.map((r) => r.agent)).toEqual(["discovery_leaders", "discovery_leaders"]);
  });

  describe("the schedule's discovery agents, each feeding one analyst", () => {
    const FEEDS = ["discovery_earnings_winners", "discovery_second_look", "discovery_leaders", "discovery_fda_dates", "discovery_quality_bench", "discovery_fundamental_acceleration"];
    const settings: Setting[] = FEEDS.map((agent) => ({ accountId: "acct_1", agent, mode: "ON" as const, sendsPerRun: 3, analystIds: ["analyst_a"] }));
    const ranAt = async (at: string, cron: string, tradingDay = true) => {
      const { SCHEDULE } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
      const { runs, fire } = await load([...SCHEDULE], { settings, tradingDay });
      await fire(at, cron);
      return runs.map((r) => [r.agent, r.target.analystId]);
    };

    it("runs every one due on a Monday at 6:30 PM, once each, whichever of their crons it is handed", async () => {
      const monday = [["discovery_earnings_winners", "analyst_a"], ["discovery_second_look", "analyst_a"], ["discovery_fda_dates", "analyst_a"]];
      expect(await ranAt("2026-12-14T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1-5")).toEqual(monday);
      expect(await ranAt("2026-12-21T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1")).toEqual(monday);
    });

    it("runs Earnings winners and Leaders on a Friday, Earnings winners alone on a Tuesday", async () => {
      expect(await ranAt("2026-12-18T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1-5")).toEqual([["discovery_earnings_winners", "analyst_a"], ["discovery_leaders", "analyst_a"]]);
      expect(await ranAt("2026-12-15T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1-5")).toEqual([["discovery_earnings_winners", "analyst_a"]]);
    });

    it("reads the minute from the cron it is handed, when the event's time is a little late or early", async () => {
      const monday = [["discovery_earnings_winners", "analyst_a"], ["discovery_second_look", "analyst_a"], ["discovery_fda_dates", "analyst_a"]];
      expect(await ranAt("2026-12-14T18:31:02-05:00", "TZ=America/New_York 30 18 * * 1-5")).toEqual(monday);
      expect(await ranAt("2026-12-14T18:29:59.990-05:00", "TZ=America/New_York 30 18 * * 1")).toEqual(monday);
    });

    it("runs Fundamental acceleration alone at 6:45 PM on a trading evening, and not on a closed one", async () => {
      expect(await ranAt("2026-12-14T18:45:00-05:00", "TZ=America/New_York 45 18 * * 1-5")).toEqual([["discovery_fundamental_acceleration", "analyst_a"]]);
      expect(await ranAt("2027-01-01T18:45:00-05:00", "TZ=America/New_York 45 18 * * 1-5", false)).toEqual([]);
    });

    it("runs Quality bench on a closed 1st, the Friday agents due with it skipping the holiday", async () => {
      expect(await ranAt("2027-01-01T18:30:00-05:00", "TZ=America/New_York 30 18 * * 1-5", false)).toEqual([["discovery_quality_bench", "analyst_a"]]);
    });
  });

  it("with no time on the event, reads the time once, in a step, and the minute from the cron it is handed", async () => {
    const { runs, steps, fire } = await load([MONDAYS, FRIDAYS]);
    jest.spyOn(Date, "now").mockReturnValue(new Date("2026-12-18T18:42:00-05:00").getTime());
    await fire("", "TZ=America/New_York 30 18 * * 5");
    expect(steps[0]).toBe("fired-at");
    expect(runs.map((r) => r.agent)).toEqual(["discovery_leaders", "discovery_leaders"]);
  });
});

it("on a market holiday, runs only the agents that run when the market is closed", async () => {
  const { runs, fire } = await load([PM, SCOUT], { tradingDay: false });
  await fire(TUESDAY_10_AM);
  expect(runs.map((r) => r.agent)).toEqual(["morning_run", "morning_run", "morning_run"]);
});

describe("a discovery agent: one run per enabled analyst it feeds, while the owner has it on Trial or On", () => {
  const SCOUTING: ScheduledAgent = { agent: "discovery", cron: "0 9 * * 2,4", per: "feeds", marketDaysOnly: true, on: true, message: "Find this analyst's next stocks." };
  const fire = async (settings: Setting[]) => {
    const l = await load([SCOUTING], { settings });
    await l.fire("2026-12-15T09:00:00-05:00", "TZ=America/New_York 0 9 * * 2,4");
    return l.runs;
  };

  it("runs for each analyst it feeds that is enabled, in each account where it is on Trial or On, with its kickoff", async () => {
    const runs = await fire([
      { accountId: "acct_1", agent: "discovery", mode: "TRIAL", sendsPerRun: 3, analystIds: ["analyst_b", "analyst_paused"] },
      { accountId: "acct_2", agent: "discovery", mode: "ON", sendsPerRun: 5, analystIds: ["analyst_c"] },
    ]);
    expect(runs).toEqual([
      { agent: "discovery", target: { accountId: "acct_1", environment: "LIVE", userId: "user_1", analystId: "analyst_b" }, message: "Find this analyst's next stocks." },
      { agent: "discovery", target: { accountId: "acct_2", environment: "PAPER", userId: "user_2", analystId: "analyst_c" }, message: "Find this analyst's next stocks." },
    ]);
  });

  it("runs nothing where it is Off, feeds no analyst, or has no settings", async () => {
    expect(await fire([])).toEqual([]);
    expect(await fire([{ accountId: "acct_1", agent: "discovery", mode: "OFF", sendsPerRun: 3, analystIds: ["analyst_a"] }])).toEqual([]);
    expect(await fire([{ accountId: "acct_1", agent: "discovery", mode: "ON", sendsPerRun: 3, analystIds: [] }])).toEqual([]);
  });

  it("never runs for an analyst of another account, even one named in its list", async () => {
    expect(await fire([{ accountId: "acct_1", agent: "discovery", mode: "ON", sendsPerRun: 3, analystIds: ["analyst_c"] }])).toEqual([]);
  });

  it("reads only its own settings: another discovery agent's switch doesn't run it", async () => {
    expect(await fire([{ accountId: "acct_1", agent: "discovery_leaders", mode: "ON", sendsPerRun: 3, analystIds: ["analyst_a"] }])).toEqual([]);
  });
});

describe("the schedule", () => {
  it("has the Portfolio Manager on, Thursday at 10:30 AM, per book, on market days", () => {
    const { SCHEDULE } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    expect(SCHEDULE).toContainEqual({
      agent: "portfolio_manager",
      cron: "30 10 * * 4",
      per: "book",
      marketDaysOnly: true,
      on: true,
    });
  });

  it("has the look back on, Friday at 5:00 PM, per book, on market days, with no message", () => {
    const { SCHEDULE, whenItRuns } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    expect(SCHEDULE).toContainEqual({ agent: "look_back", cron: "0 17 * * 5", per: "book", marketDaysOnly: true, on: true });
    expect(whenItRuns({ id: "look_back" })).toBe("Friday at 5:00 PM ET, one run per traded book.");
  });

  it("has the desk review on, the 1st of each month at 6:00 PM, per book, any day, with no message", () => {
    const { SCHEDULE, whenItRuns } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    expect(SCHEDULE).toContainEqual({ agent: "desk_review", cron: "0 18 1 * *", per: "book", marketDaysOnly: false, on: true });
    expect(whenItRuns({ id: "desk_review" })).toBe("The 1st of each month at 6:00 PM ET, one run per traded book.");
  });

  it("has a way to run each agent on it", async () => {
    const { SCHEDULE } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const { scheduled } = await load([...SCHEDULE], { standIns: false });
    for (const line of SCHEDULE) expect([line.agent, Boolean(scheduled[line.agent])]).toEqual([line.agent, true]);
  });

  it("says when each agent runs, from its line: the record keeps no second copy of the time, only the event that also starts it", () => {
    const { whenItRuns, cronInWords } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const { PORTFOLIO_MANAGER } = jest.requireActual("@/lib/agent/engine/agents/portfolio-manager") as typeof import("@/lib/agent/engine/agents/portfolio-manager");
    expect(PORTFOLIO_MANAGER.runsWhen).toBe("Also when the account's market trigger fires (Settings → Triggers).");
    expect(whenItRuns(PORTFOLIO_MANAGER)).toBe("Thursday at 10:30 AM ET, one run per traded book. Also when the account's market trigger fires (Settings → Triggers).");
    expect(whenItRuns({ id: "morning_run" }, [OFF])).toBe("Sunday at 9:30 AM ET, one run per analyst. Off until you turn it on.");
    expect(whenItRuns({ id: "chat", runsWhen: "When you write to it." })).toBe("When you write to it.");
    expect(cronInWords("30 7 * * 1-5")).toBe("Weekdays at 7:30 AM ET");
    expect(cronInWords("0 20 * * *")).toBe("Every day at 8:00 PM ET");
    expect(cronInWords("15 16 * * 1,3,5")).toBe("Monday, Wednesday and Friday at 4:15 PM ET");
    expect(cronInWords("30 18 1 * *")).toBe("The 1st of each month at 6:30 PM ET");
    expect(cronInWords("0 9 2,3,11,15-16 * *")).toBe("The 2nd, 3rd, 11th, 15th and 16th of each month at 9:00 AM ET");
  });

  it("sets a day of the month or a day of the week on each line, never both: a cron with both runs on either one", () => {
    const { SCHEDULE } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    for (const s of SCHEDULE) {
      const [, , dom, , dow] = s.cron.split(" ");
      expect([s.agent, dom === "*" || dow === "*"]).toEqual([s.agent, true]);
    }
  });

  it("has Earnings winners each trading evening, Second review and FDA dates each Monday, Leaders each Friday and Quality bench on the 1st of each month, per analyst each feeds, after the screen table, its switch the owner's, its kickoff its message", () => {
    const { SCHEDULE, whenItRuns } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    expect(SCHEDULE.filter((s) => s.per === "feeds")).toEqual([
      { agent: "discovery_earnings_winners", cron: "30 18 * * 1-5", per: "feeds", marketDaysOnly: true, on: true, message: "Work today's earnings reports for this analyst." },
      { agent: "discovery_second_look", cron: "30 18 * * 1", per: "feeds", marketDaysOnly: true, on: true, message: "Take a second look at this analyst's recent earnings reports." },
      { agent: "discovery_leaders", cron: "30 18 * * 5", per: "feeds", marketDaysOnly: true, on: true, message: "Find this analyst's leaders this week." },
      { agent: "discovery_fda_dates", cron: "30 18 * * 1", per: "feeds", marketDaysOnly: true, on: true, message: "Find the FDA decisions coming up for this analyst." },
      { agent: "discovery_quality_bench", cron: "30 18 1 * *", per: "feeds", marketDaysOnly: false, on: true, message: "Refresh this analyst's bench of quality businesses." },
      { agent: "discovery_fundamental_acceleration", cron: "45 18 * * 1-5", per: "feeds", marketDaysOnly: true, on: true, message: "Find the companies whose business is speeding up for this analyst." },
    ]);
    expect(whenItRuns({ id: "discovery_earnings_winners" })).toBe("Weekdays at 6:30 PM ET, one run per analyst it feeds, while it is on Trial or On.");
    expect(whenItRuns({ id: "discovery_second_look" })).toBe("Monday at 6:30 PM ET, one run per analyst it feeds, while it is on Trial or On.");
    expect(whenItRuns({ id: "discovery_leaders" })).toBe("Friday at 6:30 PM ET, one run per analyst it feeds, while it is on Trial or On.");
    expect(whenItRuns({ id: "discovery_fda_dates" })).toBe("Monday at 6:30 PM ET, one run per analyst it feeds, while it is on Trial or On.");
    expect(whenItRuns({ id: "discovery_quality_bench" })).toBe("The 1st of each month at 6:30 PM ET, one run per analyst it feeds, while it is on Trial or On.");
    expect(whenItRuns({ id: "discovery_fundamental_acceleration" })).toBe("Weekdays at 6:45 PM ET, one run per analyst it feeds, while it is on Trial or On.");
  });

  it("runs every scheduled agent as a run that takes no messages, so its page never starts a second agent on it", () => {
    const { SCHEDULE } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const { READ_ONLY_RUN_MODES } = jest.requireActual("@/lib/runs/modes") as typeof import("@/lib/runs/modes");
    const { runModeOf } = jest.requireActual("@/lib/runs/agent-runs") as typeof import("@/lib/runs/agent-runs");
    for (const s of SCHEDULE) expect([s.agent, READ_ONLY_RUN_MODES.has(runModeOf(s.agent))]).toEqual([s.agent, true]);
  });

  it("is due by the minute in New York, in winter and in summer", () => {
    const { dueAt } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const agents = (at: string) => dueAt(new Date(at)).map((s) => s.agent);
    expect(agents("2026-12-17T10:30:00-05:00")).toEqual(["portfolio_manager"]);
    expect(agents("2026-12-18T17:00:00-05:00")).toEqual(["look_back"]);
    // Monday June 1, 2026, in daylight time: four on one minute and one day.
    expect(agents("2026-06-01T18:30:00-04:00")).toEqual(["discovery_earnings_winners", "discovery_second_look", "discovery_fda_dates", "discovery_quality_bench"]);
    expect(agents("2026-06-01T18:30:00-05:00")).toEqual([]);
    expect(agents("2026-06-01T18:31:00-04:00")).toEqual([]);
    expect(agents("2026-12-19T18:30:00-05:00")).toEqual([]);
    // Friday January 1, 2027, a market holiday: the desk review runs any day.
    expect(agents("2027-01-01T18:00:00-05:00")).toEqual(["desk_review"]);
  });

  it("reads a cron's lists, ranges, steps and Sunday as 0 or 7, and a day of the month and of the week as either one", () => {
    const { dueAt } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const line = (cron: string): ScheduledAgent => ({ agent: "morning_run", cron, per: "analyst", marketDaysOnly: false, on: true });
    const due = (cron: string, at: string) => dueAt(new Date(at), [line(cron)]).length === 1;
    const sunday = "2026-12-13T09:00:00-05:00";
    expect(due("0 9 * * 7", sunday)).toBe(true);
    expect(due("0 9 * * 0", sunday)).toBe(true);
    expect(due("0 9 * * 1-5", sunday)).toBe(false);
    expect(due("0 9 * * 5-7", sunday)).toBe(true);
    expect(due("0 9 * * 1,3,5", "2026-12-16T09:00:00-05:00")).toBe(true);
    expect(due("*/15 9-10 * * *", "2026-12-16T10:45:00-05:00")).toBe(true);
    expect(due("*/15 9-10 * * *", "2026-12-16T10:50:00-05:00")).toBe(false);
    expect(due("0 0 * * *", "2026-12-16T00:00:00-05:00")).toBe(true);
    expect(due("30 18 1 * *", "2027-01-01T18:30:00-05:00")).toBe(true);
    expect(due("30 18 1 6 *", "2027-01-01T18:30:00-05:00")).toBe(false);
    expect(due("30 18 1-7 * 1", "2026-12-14T18:30:00-05:00")).toBe(true);
    expect(due("30 18 1-7 * 1", "2026-12-03T18:30:00-05:00")).toBe(true);
    expect(due("30 18 1-7 * 1", "2026-12-15T18:30:00-05:00")).toBe(false);
  });

  it("fits Inngest: one to ten distinct times", () => {
    const { scheduleTriggers } = jest.requireActual("@/lib/agent/engine/schedule") as typeof import("@/lib/agent/engine/schedule");
    const n = scheduleTriggers().length;
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(10);
  });
});
