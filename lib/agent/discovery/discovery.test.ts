/**
 * Earnings winners, the first discovery agent (expert review 5.9-4): its
 * request from its record (its own
 * text; the date line, its book and its playbooks' rules are its context,
 * and the schedule's kickoff its message), its five tools, and no number
 * that is a setting or a playbook's. Then every discovery agent's send under
 * the owner's settings (Trial saves and sends nothing, On sends, both under
 * the limit, every pick saved), and the earnings calendar block.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import type { ToolSet } from "ai";
import { readFileSync } from "fs";
import { join } from "path";
import { composeAgentRequest, dateLine } from "@/lib/agent/engine/engine";
import { answered } from "@/lib/agent/engine/calls";
import { EARNINGS_WINNERS } from "@/lib/agent/engine/agents/earnings-winners";
import { SECOND_LOOK } from "@/lib/agent/engine/agents/second-look";
import { LEADERS } from "@/lib/agent/engine/agents/leaders";
import { FDA_DATES } from "@/lib/agent/engine/agents/fda-dates";
import { QUALITY_BENCH } from "@/lib/agent/engine/agents/quality-bench";
import { FUNDAMENTAL_ACCELERATION } from "@/lib/agent/engine/agents/fundamental-acceleration";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { namedPlaybooksText, playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { eventWindowOf, getSetup } from "@/lib/agent/knowledge/setups";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { withDiscoverySends, type Pick } from "./run";
import { DISCOVERY_AGENTS } from "./agents";

const NOW = new Date("2026-11-18T23:30:00Z");
const KICKOFF = SCHEDULE.find((s) => s.agent === "discovery_earnings_winners")!.message!;
const TPL = (id: string) => playbookTemplates(null, id);
/** A hunter's playbooks as its up-front get_playbooks call names them, in their one text. */
const playbooksOf = (record: { calls?: readonly { tool: string; input: unknown }[] }) =>
  namedPlaybooksText(((record.calls ?? []).find((c) => c.tool === "get_playbooks")?.input as { names: string[] }).names.map((id) => getSetup(id)!), TPL);
const RULES = playbooksOf(EARNINGS_WINNERS);

describe("Earnings winners: its request", () => {
  const built = composeAgentRequest(EARNINGS_WINNERS, { now: NOW, environment: "PAPER", message: KICKOFF }, {
    calls: answered(EARNINGS_WINNERS, { analystId: "a1" }, { get_analysts: "## Analyst: PEAD Specialist\n\nI buy the drift.", get_playbooks: RULES }),
  });

  it("opens with its own text, with how to write imported, and reads its analyst and its playbooks before its first message", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-earnings-winners.md"]);
    expect(built.calls!.map((c) => c.tool)).toEqual(["get_analysts", "get_playbooks"]);
    expect(built.instructions).toContain("## How you write");
  });

  it("starts with the date line and the schedule's kickoff, its playbooks read before it (the test it screens with)", () => {
    expect(KICKOFF).toBe("Work today's earnings reports for this analyst.");
    expect(RULES).toContain("What qualifies a buy:");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), KICKOFF].join("\n\n"));
    expect(built.calls!.find((c) => c.tool === "get_playbooks")!.output).toBe(RULES);
  });

  it("has every stock (the screen, the calendar, one in full), its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stocks", "web_search"]);
  });

  it("names no number of its own: the test's numbers are the playbook's, the limit the owner's, and it names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-earnings-winners.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Second review: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_second_look")!.message!;
  const rules = playbooksOf(SECOND_LOOK);
  const built = composeAgentRequest(SECOND_LOOK, { now: NOW, environment: "PAPER", message: kickoff }, {
    calls: answered(SECOND_LOOK, { analystId: "a1" }, { get_analysts: "## Analyst: PEAD Specialist\n\nI buy the drift.", get_playbooks: rules }),
  });

  it("opens with its own text; starts with the date line and the kickoff, after reading both playbooks (the report's test and the pullback's)", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-second-look.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Take a second look at this analyst's recent earnings reports.");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), kickoff].join("\n\n"));
    expect(built.calls!.find((c) => c.tool === "get_playbooks")!.output).toBe(rules);
  });

  it("has every stock (the screen, one in full), its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stocks", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-second-look.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Leaders: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_leaders")!.message!;
  const rules = playbooksOf(LEADERS);
  const built = composeAgentRequest(LEADERS, { now: NOW, environment: "PAPER", message: kickoff }, {
    calls: answered(LEADERS, { analystId: "a1" }, { get_analysts: "## Analyst: Tech Leaders\n\nI buy the leaders of a new technology cycle.", get_playbooks: rules }),
  });

  it("opens with its own text; starts with the date line and the kickoff, after reading its playbooks (the uptrend test is theirs)", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-leaders.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Find this analyst's leaders this week.");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), kickoff].join("\n\n"));
    expect(built.calls!.find((c) => c.tool === "get_playbooks")!.output).toBe(rules);
  });

  it("has every stock (the screen, one in full), its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stocks", "web_search"]);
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
  const playbooks = playbooksOf(FDA_DATES);
  const built = composeAgentRequest(FDA_DATES, { now: NOW, environment: "PAPER", message: kickoff }, {
    calls: answered(FDA_DATES, { analystId: "a1" }, { get_analysts: "## Analyst: Catalyst Event PM\n\nI trade dated FDA decisions.", get_playbooks: playbooks }),
  });

  it("opens with its own text; starts with the date line and the kickoff, after reading its playbooks, each in its one text (the buying window is the buy's)", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-fda-dates.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Find the FDA decisions coming up for this analyst.");
    const [closes, opens] = eventWindowOf(PLAYBOOK_TEMPLATES.PRE_CATALYST)!;
    expect(playbooks).toContain(`within ${opens} to ${closes} days before the event date`);
    expect(built.message).toBe([dateLine(NOW, "PAPER"), kickoff].join("\n\n"));
    expect(built.calls!.find((c) => c.tool === "get_playbooks")!.output).toBe(playbooks);
  });

  it("has the FDA calendar, every stock, its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stocks", "web_search"]);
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
  const playbooks = playbooksOf(QUALITY_BENCH);
  const built = composeAgentRequest(QUALITY_BENCH, { now: NOW, environment: "PAPER", message: kickoff }, {
    calls: answered(QUALITY_BENCH, { analystId: "a1" }, { get_analysts: "## Analyst: Secular Compounder\n\nI own great businesses riding long themes.", get_playbooks: playbooks }),
  });

  it("opens with its own text; starts with the date line and the kickoff, after reading its playbooks, each in its one text (the test of the business and where the price must be)", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-quality-bench.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Refresh this analyst's bench of quality businesses.");
    expect(playbooks).toContain("Return on capital");
    expect(playbooks).toContain("above the 200-day average");
    expect(built.message).toBe([dateLine(NOW, "PAPER"), kickoff].join("\n\n"));
    expect(built.calls!.find((c) => c.tool === "get_playbooks")!.output).toBe(playbooks);
  });

  it("has every stock (the screen, one in full), its filings, the analyst's past theses, the web and the Writer's dispatch, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_sec_filings", "get_stocks", "web_search"]);
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-quality-bench.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

describe("Fundamental acceleration: its request", () => {
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery_fundamental_acceleration")!.message!;
  const screen = "0 of 5,640 in the Nov 18 close's table match.";
  const built = composeAgentRequest(FUNDAMENTAL_ACCELERATION, { now: NOW, environment: "PAPER", message: kickoff }, {
    calls: answered(FUNDAMENTAL_ACCELERATION, { analystId: "a1" }, { get_analysts: "## Analyst: PEAD Specialist\n\nI buy the drift.", get_stocks: screen }),
  });

  it("opens with its own text; starts with the date line and the kickoff, after reading its analyst and its screen, and no playbook", () => {
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["discovery-fundamental-acceleration.md"]);
    expect(built.instructions).toContain("## How you write");
    expect(kickoff).toBe("Find the companies whose business is speeding up for this analyst.");
    expect(built.calls!.map((c) => c.tool)).toEqual(["get_analysts", "get_stocks"]);
    expect(built.message).toBe([dateLine(NOW, "PAPER"), kickoff].join("\n\n"));
  });

  it("screens on the owner's agreed requirements; changing any of them needs his yes", () => {
    // The latest report on any day until the next: an EPS beat, faster revenue growth, a wider operating margin. No time window, no price move.
    const input = FUNDAMENTAL_ACCELERATION.calls!.find((c) => c.tool === "get_stocks")!.input as { filters: { column: string }[] };
    expect(input).toEqual({
      analyst_universe: true,
      ours: "leave_out",
      filters: [
        { column: "eps_surprise", min: 0.1 },
        { column: "growth_change", min: 0.1 },
        { column: "operating_margin_change", min: 0.1 },
        { column: "market_cap", min: 200_000_000 },
      ],
      sort_by: "growth_change",
    });
    const columns = input.filters.map((f) => f.column);
    for (const never of ["sessions_since_report", "report_day_move", "report_day_vs_sp", "report_reaction"]) expect(columns).not.toContain(never);
    expect(built.calls!.find((c) => c.tool === "get_stocks")!.input).toEqual(input);
  });

  it("has the same tools as Earnings winners, and no trade tool", () => {
    expect([...built.tools].sort()).toEqual([...EARNINGS_WINNERS.tools].sort());
  });

  it("names no number of its own and names no tool as a rule", () => {
    const own = readFileSync(join(__dirname, "../engine/agents/discovery-fundamental-acceleration.md"), "utf8").split("\n@")[0].replace(/^\d+\. /gm, "");
    expect(own).not.toMatch(/\d/);
    expect(own).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});

it("the discovery agents are the records of the schedule's per-feeds lines, each run after the 5:30 PM screen table", () => {
  expect(DISCOVERY_AGENTS.map((r) => r.id)).toEqual(["discovery_earnings_winners", "discovery_second_look", "discovery_leaders", "discovery_fda_dates", "discovery_quality_bench", "discovery_fundamental_acceleration"]);
  expect(DISCOVERY_AGENTS).toEqual([EARNINGS_WINNERS, SECOND_LOOK, LEADERS, FDA_DATES, QUALITY_BENCH, FUNDAMENTAL_ACCELERATION]);
  for (const r of DISCOVERY_AGENTS) {
    const [minute, hour] = SCHEDULE.find((s) => s.agent === r.id)!.cron.split(" ").map(Number);
    expect(hour * 60 + minute).toBeGreaterThan(17 * 60 + 30);
  }
  expect(SCHEDULE.find((s) => s.agent === "discovery_second_look")!.cron).toBe("30 18 * * 1");
  expect(SCHEDULE.find((s) => s.agent === "discovery_leaders")!.cron).toBe("30 18 * * 5");
  expect(SCHEDULE.find((s) => s.agent === "discovery_fda_dates")!.cron).toBe("30 18 * * 1");
  expect(SCHEDULE.find((s) => s.agent === "discovery_quality_bench")!.cron).toBe("30 18 1 * *");
  expect(SCHEDULE.find((s) => s.agent === "discovery_fundamental_acceleration")!.cron).toBe("45 18 * * 1-5");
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
