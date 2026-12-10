/**
 * Earnings winners, the first discovery agent (expert review 5.9-4): its
 * request from its record (the analyst opens its instructions, then its own
 * text; the date line, its book and its playbooks' rules are its context,
 * and the schedule's kickoff its message), its five tools, and no number
 * that is a setting or a playbook's. Then every discovery agent's send under
 * the owner's settings (Trial saves and sends nothing, On sends, both under
 * the limit, every pick saved), and the earnings calendar block read the way
 * get_earnings_calendar hands it to the model.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import type { ToolSet } from "ai";
import { readFileSync } from "fs";
import { join } from "path";
import { composeAgentRequest, dateLine } from "@/lib/agent/engine/engine";
import { EARNINGS_WINNERS } from "@/lib/agent/engine/agents/earnings-winners";
import { SECOND_LOOK } from "@/lib/agent/engine/agents/second-look";
import { LEADERS } from "@/lib/agent/engine/agents/leaders";
import { FDA_DATES } from "@/lib/agent/engine/agents/fda-dates";
import { QUALITY_BENCH } from "@/lib/agent/engine/agents/quality-bench";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { analystPlaybooksText } from "@/lib/agent/context/playbooks";
import { playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { eventWindowOf, getSetup } from "@/lib/agent/knowledge/setups";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { withDiscoverySends, type Pick } from "./run";
import { DISCOVERY_AGENTS } from "./agents";
import { earningsCalendar } from "@/lib/agent/context/earnings-calendar";

const NOW = new Date("2026-11-18T23:30:00Z");
const KICKOFF = SCHEDULE.find((s) => s.agent === "discovery_earnings_winners")!.message!;
const BOOK = "## The book\nHolding (1):\n- IOT · PEAD Specialist · Samsara keeps winning fleets.\nWatching (0):\n- none";
const TPL = (id: string) => playbookTemplates(null, id);
const RULES = analystPlaybooksText([getSetup("PEAD")!], TPL, null)!;

describe("Earnings winners: its request", () => {
  const built = composeAgentRequest(EARNINGS_WINNERS, { now: NOW, environment: "PAPER", message: KICKOFF }, {
    context: { the_analyst: "## Analyst: PEAD Specialist\n\nI buy the drift.", analyst_room: null, the_book: BOOK, playbooks: RULES },
  });

  it("opens its instructions with the analyst, then its own text, with how to write imported", () => {
    expect(built.instructions.startsWith("## Analyst: PEAD Specialist")).toBe(true);
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery-earnings-winners.md"]);
    expect(built.instructions).toContain("## How you write");
  });

  it("starts with the date line, its book and its playbooks (the test it screens with), then the schedule's kickoff", () => {
    expect(KICKOFF).toBe("Work today's earnings reports for this analyst.");
    expect(RULES).toContain("What qualifies a buy:");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), BOOK, RULES, KICKOFF].join("\n\n"));
  });

  it("has the screen, the calendar, one stock's data, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_earnings_calendar", "get_sec_filings", "get_stock_data", "get_theses", "screen_stocks", "web_search"]);
  });

  it("names no number of its own: the test's numbers are the playbook's, the limit the owner's, and it names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-earnings-winners.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Second review: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_second_look")!.message!;
  const rules = analystPlaybooksText([getSetup("PEAD")!, getSetup("MA_PULLBACK")!], TPL, null)!;
  const built = composeAgentRequest(SECOND_LOOK, { now: NOW, environment: "PAPER", message: kickoff }, {
    context: { the_analyst: "## Analyst: PEAD Specialist\n\nI buy the drift.", analyst_room: null, the_book: BOOK, playbooks: rules },
  });

  it("opens with the analyst, then its own text; starts with the date line, its book and both playbooks (the report's test and the pullback's), then the kickoff", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery-second-look.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Take a second look at this analyst's recent earnings reports.");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), BOOK, rules, kickoff].join("\n\n"));
  });

  it("has the screen, one stock's data, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stock_data", "get_theses", "screen_stocks", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-second-look.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Leaders: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_leaders")!.message!;
  const rules = analystPlaybooksText(["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK", "SECTOR_SELLOFF_LEADER"].map((id) => getSetup(id)!), TPL, null)!;
  const built = composeAgentRequest(LEADERS, { now: NOW, environment: "PAPER", message: kickoff }, {
    context: { the_analyst: "## Analyst: Tech Leaders\n\nI buy the leaders of a new technology cycle.", analyst_room: null, the_book: BOOK, playbooks: rules },
  });

  it("opens with the analyst, then its own text; starts with the date line, its book and its playbooks (the uptrend test is theirs), then the kickoff", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery-leaders.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Find this analyst's leaders this week.");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), BOOK, rules, kickoff].join("\n\n"));
  });

  it("has the screen, one stock's data, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stock_data", "get_theses", "screen_stocks", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-leaders.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("FDA dates: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_fda_dates")!.message!;
  // Its playbooks in their one text (expert review 1.16-6): the run-up's buy line says the buying window.
  const playbooks = analystPlaybooksText([getSetup("PRE_CATALYST")!], (id) => playbookTemplates(null, id), null)!;
  const built = composeAgentRequest(FDA_DATES, { now: NOW, environment: "PAPER", message: kickoff }, {
    context: { the_analyst: "## Analyst: Catalyst Event PM\n\nI trade dated FDA decisions.", analyst_room: null, the_book: BOOK, playbooks },
  });

  it("opens with the analyst, then its own text; starts with the date line, its book and its playbooks, each in its one text (the buying window is the buy's), then the kickoff", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery-fda-dates.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Find the FDA decisions coming up for this analyst.");
    const [closes, opens] = eventWindowOf(PLAYBOOK_TEMPLATES.PRE_CATALYST)!;
    expect(playbooks).toContain(`within ${opens} to ${closes} days before the event date`);
    expect(built.message).toBe([dateLine(NOW, "PAPER"), BOOK, playbooks, kickoff].join("\n\n"));
  });

  it("has the FDA calendar, one stock's data, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_catalyst_calendar", "get_sec_filings", "get_stock_data", "get_theses", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-fda-dates.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Quality bench: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_quality_bench")!.message!;
  // Its playbooks in their one text (expert review 1.16-6): the test of the business and where the price must be.
  const playbooks = analystPlaybooksText([getSetup("COMPOUNDER_ACCUMULATION")!], (id) => playbookTemplates(null, id), null)!;
  const built = composeAgentRequest(QUALITY_BENCH, { now: NOW, environment: "PAPER", message: kickoff }, {
    context: { the_analyst: "## Analyst: Secular Compounder\n\nI own great businesses riding long themes.", analyst_room: null, the_book: BOOK, playbooks },
  });

  it("opens with the analyst, then its own text; starts with the date line, its book and its playbooks, each in its one text (the test of the business and where the price must be), then the kickoff", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery-quality-bench.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Refresh this analyst's bench of quality businesses.");
    expect(playbooks).toContain("Return on capital");
    expect(playbooks).toContain("above the 200-day average");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), BOOK, playbooks, kickoff].join("\n\n"));
  });

  it("has the screen, one stock's data, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stock_data", "get_theses", "screen_stocks", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-quality-bench.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

it("the discovery agents are the records of the schedule's per-feeds lines, each run after the 5:30 PM screen table", () => {
  expect(DISCOVERY_AGENTS.map((r) => r.id)).toEqual(["discovery_earnings_winners", "discovery_second_look", "discovery_leaders", "discovery_fda_dates", "discovery_quality_bench"]);
  expect(DISCOVERY_AGENTS).toEqual([EARNINGS_WINNERS, SECOND_LOOK, LEADERS, FDA_DATES, QUALITY_BENCH]);
  for (const r of DISCOVERY_AGENTS) {
    const [minute, hour] = SCHEDULE.find((s) => s.agent === r.id)!.cron.split(" ").map(Number);
    expect(hour * 60 + minute).toBeGreaterThan(17 * 60 + 30);
  }
  expect(SCHEDULE.find((s) => s.agent === "discovery_second_look")!.cron).toBe("30 18 * * 1");
  expect(SCHEDULE.find((s) => s.agent === "discovery_leaders")!.cron).toBe("30 18 * * 5");
  expect(SCHEDULE.find((s) => s.agent === "discovery_fda_dates")!.cron).toBe("30 18 * * 1");
  expect(SCHEDULE.find((s) => s.agent === "discovery_quality_bench")!.cron).toBe("30 18 1 * *");
});

type Out = { ok: boolean; error?: string; summary?: string; data?: { items?: Array<{ ticker: string; text: string }>; childRunId?: string | null } };
const BRIEF = "Beat and raised; the drift playbook fits today.";

function sends(mode: "TRIAL" | "ON", limit: number, writer: (ticker: string) => Out = (t) => ({ ok: true, summary: `Sent $${t}.`, data: { childRunId: `w_${t}` } })) {
  const sent: string[] = [];
  const picks: Pick[] = [];
  const tools = withDiscoverySends(
    { dispatch_thesis_research: { execute: async (input: { ticker: string }) => (sent.push(input.ticker), writer(input.ticker)) } } as unknown as ToolSet,
    { mode, limit, save: async (p) => void picks.push(p) },
  );
  const send = (ticker: string) => (tools.dispatch_thesis_research as unknown as { execute: (i: unknown, o: unknown) => Promise<Out> }).execute({ ticker, brief: BRIEF }, {});
  return { send, sent, picks };
}

describe("its send, on Trial", () => {
  it("saves each pick and sends nothing, and says so plainly", async () => {
    const { send, sent, picks } = sends("TRIAL", 3);
    const out = await send("zs");
    expect(out.ok).toBe(true);
    expect(out.summary).toBe("Saved $ZS as a Trial pick (1 of 3 this run). Nothing was sent to research: this agent is on Trial.");
    expect(out.data?.items?.[0]).toEqual({ kind: "ticker", ticker: "ZS", text: out.summary });
    expect(sent).toEqual([]);
    expect(picks).toEqual([{ ticker: "ZS", brief: BRIEF, mode: "TRIAL", writerRunId: null }]);
  });

  it("saves at most the limit, then refuses with the ones it saved", async () => {
    const { send, picks } = sends("TRIAL", 2);
    for (const t of ["zs", "crwd"]) expect((await send(t)).ok).toBe(true);
    const third = await send("adbe");
    expect(third).toMatchObject({ ok: false, error: "You have sent your 2 stocks for this run (ZS, CRWD). Name the rest in your write-up." });
    expect(picks.map((p) => p.ticker)).toEqual(["ZS", "CRWD"]);
  });
});

describe("its send, On", () => {
  it("sends the owner's limit to the Writer, saves each with its Writer's run, then refuses", async () => {
    const { send, sent, picks } = sends("ON", 3);
    for (const t of ["zs", "crwd", "adbe"]) expect((await send(t)).ok).toBe(true);
    const fourth = await send("nke");
    expect(fourth.ok).toBe(false);
    expect(fourth.error).toBe("You have sent your 3 stocks for this run (ZS, CRWD, ADBE). Name the rest in your write-up.");
    expect(sent).toEqual(["zs", "crwd", "adbe"]);
    expect(picks).toEqual(["ZS", "CRWD", "ADBE"].map((t) => ({ ticker: t, brief: BRIEF, mode: "ON", writerRunId: `w_${t.toLowerCase()}` })));
  });

  it("counts each send in its reply", async () => {
    const { send } = sends("ON", 1);
    expect((await send("zs")).summary).toBe("Sent $zs. (1 of 1 this run.)");
    expect((await send("crwd")).error).toBe("You have sent your 1 stock for this run (ZS). Name the rest in your write-up.");
  });

  it("holds the limit when the calls come together in one step, and picks a stock once a run", async () => {
    const { send, sent } = sends("ON", 2);
    const outs = await Promise.all(["zs", "crwd", "adbe", "nke"].map(send));
    expect(outs.map((o) => o.ok)).toEqual([true, true, false, false]);
    expect(sent).toEqual(["zs", "crwd"]);
    const again = sends("TRIAL", 3);
    await again.send("zs");
    expect(await again.send("zs")).toMatchObject({ ok: false, error: "$ZS is already picked this run." });
  });

  it("doesn't count or save a send the Writer's tool refused", async () => {
    let n = 0;
    const { send, picks } = sends("ON", 3, (t) =>
      n++ === 0 ? { ok: false, error: "in flight" } : n === 2 ? { ok: true, summary: "Dispatch refused", data: { childRunId: null } } : { ok: true, data: { childRunId: `w_${t}` } },
    );
    const results = [];
    for (const t of ["a", "b", "c", "d", "e", "f"]) results.push((await send(t)).ok);
    expect(results).toEqual([false, true, true, true, true, false]);
    expect(picks.map((p) => p.ticker)).toEqual(["C", "D", "E"]);
  });
});

describe("the earnings calendar block", () => {
  it("is get_earnings_calendar's own lines outside the book: reported in the last 7 days, reporting in the next 14", async () => {
    const asked: unknown[] = [];
    const tools = {
      get_earnings_calendar: {
        execute: async (input: { window: string }) => (
          asked.push(input),
          input.window === "reported"
            ? { ok: true, data: { lines: [{ kind: "generic", text: "1 report 2026-11-11 → 2026-11-18 (discovery set)." }, { kind: "ticker", ticker: "ZS", tag: "2026-11-17", text: "EPS $0.90 vs $0.80 est — beat by 12.5%" }] } }
            : { ok: false, error: "down" }
        ),
      },
    } as unknown as ToolSet;
    expect(await earningsCalendar(tools)).toBe(
      "## The earnings calendar\n\nReported, last 7 days:\n1 report 2026-11-11 → 2026-11-18 (discovery set).\n- $ZS 2026-11-17: EPS $0.90 vs $0.80 est — beat by 12.5%\n\nReporting, next 14 days:\nThe calendar couldn't be read.",
    );
    expect(asked).toEqual([
      { window: "reported", days: 7, scope: "universe" },
      { window: "upcoming", days: 14, scope: "universe" },
    ]);
  });
});
