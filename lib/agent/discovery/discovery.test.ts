/**
 * The Discovery agent: its request from its record (the analyst, its own
 * text and the analyst's playbooks are its instructions; the date line, its
 * book, the market numbers and what the account needs are its context, and
 * the schedule's kickoff its message), its six tools, and its send limit:
 * three a run, and never more than the analyst's free slots.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { readFileSync } from "fs";
import { join } from "path";
import type { ToolSet } from "ai";
import { composeAgentRequest, dateLine } from "@/lib/agent/engine/engine";
import { DISCOVERY, SENDS_A_RUN } from "@/lib/agent/engine/agents/discovery";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { withSendLimit } from "./run";

const NOW = new Date("2026-11-18T22:00:00Z");
const KICKOFF = SCHEDULE.find((s) => s.agent === "discovery")!.message!;
const BOOK = "## The book\nHolding (1):\n- IOT · PEAD Specialist · Samsara keeps winning fleets.\nWatching (0):\n- none";
// The LIVE book's write-up of 2026-11-25, its last section as the loader cuts it.
const NEEDS =
  "## What the account needs (the Portfolio Manager, Wed, Nov 25)\nThe account still needs more businesses with their own demand drivers and less dependence on the market's AI mood.";
const PLAYBOOKS = "## Your playbooks\nPost-earnings drift: a clean beat the market believed, in its first 3 days.";

describe("its request", () => {
  const built = composeAgentRequest(DISCOVERY, { now: NOW, environment: "LIVE", message: KICKOFF }, {
    context: { the_analyst: "## Analyst: PEAD Specialist\n\nI buy the drift.", playbooks: PLAYBOOKS, the_book: BOOK, manager_writeup: NEEDS },
  });

  it("opens its instructions with the analyst, then its own text, then the analyst's playbooks in full", () => {
    expect(built.instructions.startsWith("## Analyst: PEAD Specialist")).toBe(true);
    expect(built.parts.filter((p) => p.where === "instructions").map((p) => p.id)).toEqual(["the_analyst", "discovery.md", "playbooks"]);
  });

  it("starts with the date line, its book and what the account needs, then the schedule's kickoff", () => {
    expect(KICKOFF).toBe("Find this analyst's next stocks.");
    expect(built.message).toBe([dateLine(NOW, "LIVE"), BOOK, NEEDS, KICKOFF].join("\n\n"));
  });

  it("has its six tools: the screens, the catalyst calendar, the reads and the Writer's dispatch; no trade tool, no movers, no raw calendar", () => {
    expect([...built.tools].sort()).toEqual(["dispatch_thesis_research", "get_catalyst_calendar", "get_earnings_data", "get_stock_data", "run_screen", "web_search"]);
  });

  it("carries no number or tool name a rule would need: the limits are the tools' refusals", () => {
    const text = readFileSync(join(process.cwd(), "lib/agent/engine/agents/discovery.md"), "utf8");
    expect(text).not.toMatch(/\d/);
    expect(text).not.toMatch(/run_screen|dispatch_thesis_research|get_stock_data|web_search/);
  });
});

type Dispatch = (ticker: string) => Promise<{ ok: boolean; error?: string }>;
const dispatchOf = (tools: ToolSet): Dispatch => (ticker) =>
  (tools.dispatch_thesis_research as unknown as { execute: (i: unknown, o: unknown) => Promise<{ ok: boolean; error?: string }> }).execute({ ticker }, {});

describe("its send limit", () => {
  it("sends SENDS_A_RUN stocks to the Writer, then refuses with the ones it sent", async () => {
    const sent: string[] = [];
    const dispatch = dispatchOf(withSendLimit({ dispatch_thesis_research: { execute: async (input: { ticker: string }) => (sent.push(input.ticker), { ok: true }) } } as unknown as ToolSet));
    for (const t of ["zs", "crwd", "adbe"]) expect((await dispatch(t)).ok).toBe(true);
    const fourth = await dispatch("nke");
    expect(fourth.ok).toBe(false);
    expect(fourth.error).toBe(`You have sent your ${SENDS_A_RUN} stocks for this run (ZS, CRWD, ADBE). Name the rest in your write-up.`);
    expect(sent).toEqual(["zs", "crwd", "adbe"]);
  });

  it("never sends more than the analyst's free slots: a drift send is a buy at the next open", async () => {
    // The PEAD Specialist on 2026-11-24: 6 slots, 3 held (KEYS, IOT, NVDA) and one buy waiting → 2 free.
    const dispatch = dispatchOf(withSendLimit({ dispatch_thesis_research: { execute: async () => ({ ok: true }) } } as unknown as ToolSet, 2));
    expect((await dispatch("tgt")).ok).toBe(true);
    expect((await dispatch("zim")).ok).toBe(true);
    expect((await dispatch("powl")).error).toBe("The analyst has 2 free slots and you have sent TGT, ZIM. Name the rest in your write-up.");
  });

  it("a full analyst sends nothing, and is told why", async () => {
    const dispatch = dispatchOf(withSendLimit({ dispatch_thesis_research: { execute: async () => ({ ok: true }) } } as unknown as ToolSet, 0));
    expect((await dispatch("tgt")).error).toBe("The analyst has no free slot: a stock sent now would come back as a buy it can't make. Name the best in your write-up.");
  });

  it("doesn't count a send the tool refused", async () => {
    let n = 0;
    const dispatch = dispatchOf(withSendLimit({ dispatch_thesis_research: { execute: async () => (n++ === 0 ? { ok: false, error: "in flight" } : { ok: true }) } } as unknown as ToolSet));
    const results = [];
    for (const t of ["a", "b", "c", "d", "e"]) results.push((await dispatch(t)).ok);
    expect(results).toEqual([false, true, true, true, false]);
  });
});
