/**
 * The move on a watch (expert review 1.16-5): the playbook choice on a watch does what it does on a stock we hold.
 * The old playbook's lines come off and the new one's go on, priced from today's chart, by the Writer's own rule
 * (watchMoveWrites); one Activity line says the move. A line code can't price today is left off and named with why,
 * as the Writer's save does (Dave, Dec 9: one rule for both). The call goes through the tool's own input schema, then
 * the real save.
 */
import type { z } from "zod";
import { replayTool, thesisRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookWatchTriggers } from "@/lib/agent/knowledge/playbooks";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";

/** A chart with every number a watch's lines read: a base under $105, a 20-day high of $106. */
const CHART = {
  price: 100, base: { pivot: 105, low: 90 }, range: { high20: 106, low20: 92, high52w: 120, low52w: 70 },
  swings: { lastHigh: { price: 112, date: "2026-11-01" }, lastLow: { price: 93, date: "2026-11-06" } },
  flush: { low: { price: 88, date: "2026-10-20" }, higherLow: { price: 93, date: "2026-11-06" } },
  gaps: [{ date: "2026-11-03", direction: "UP", pct: 6, volumeRatio: 2, low: 95, mid: 97, high: 99 }],
  reportDay: { reportDate: "2026-11-02", hour: "amc", date: "2026-11-03", pct: 7, openPct: 6, spyPct: -1, volumeRatio: 2.4, low: 95, mid: 97, high: 99, sessionsAgo: 2 },
} as unknown as PriceStructure;
const THESIS = "axgn_watch";

/** A watch's lines as its playbook wrote them, plus one the owner set. */
const linesOf = (setupId: keyof typeof PLAYBOOK_TEMPLATES): Trigger[] => [
  ...playbookWatchTriggers(PLAYBOOK_TEMPLATES[setupId], CHART, "2027-01-21").triggers.map((t, i) => ({ ...triggerInputSchema.parse(t), id: `${setupId.toLowerCase()}-${i}`, source: "DEFAULT", createdAt: "2026-12-01T15:00:00.000Z" }) as unknown as Trigger),
  { id: "owner-1", action: "REVIEW", predicate: { watch: "price", is: "below", value: 80 }, rationale: "Mine.", source: "PRINCIPAL", createdAt: "2026-12-01T15:00:00.000Z" } as unknown as Trigger,
];

async function move(to: string, from: keyof typeof PLAYBOOK_TEMPLATES, chart: object | null = CHART, row: Partial<Row> = {}, more: Record<string, unknown> = {}) {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", runMode: "RESEARCH_RUN" } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "AXGN", status: "WATCHING", direction: "LONG", setupId: from, analystId: REPLAY_ANALYST_ID, triggers: linesOf(from), ...row })],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
    },
    args: schema.parse({ thesis_id: THESIS, setup_id: to, ...more }) as Record<string, unknown>,
    ctx: { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID },
    quotes: { AXGN: 100 },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => chart }) },
  });
}
const stored = (r: Awaited<ReturnType<typeof move>>) => r.db.store.thesis.find((t) => t.id === THESIS)!;
const activity = (r: Awaited<ReturnType<typeof move>>) =>
  r.db.store.thesisUpdate.flatMap((u) => ((u.fieldChanges as { triggerOps?: { to: Array<{ text: string }> } })?.triggerOps?.to ?? []).map((o) => o.text));

describe("the move on a watch", () => {
  it("from its watching playbook onto a way: the reviews come off, the way's lines go on, the owner's line stays", async () => {
    const r = await move("BASE_BREAKOUT", "LEADER_WATCH");
    expect(r.refused).toBe(false);
    expect(stored(r).setupId).toBe("BASE_BREAKOUT");
    const now = stored(r).triggers as Trigger[];
    expect(now.some((t) => t.id.startsWith("leader_watch-"))).toBe(false);
    expect(now.find((t) => t.id === "owner-1")).toBeTruthy();
    expect(triggerSentences(stored(r))).toContain("Buy if above $105 and on 1.5× normal volume or more and below $110.25");
    const line = activity(r).find((l) => l.startsWith("Playbook now"));
    expect(line).toMatch(/^Playbook now Base breakout, was Tech leader watch: \d+ lines of the old playbook's came off; \d+ lines? of Base breakout's went on\.$/);
    expect(typeof r.result.data?.playbook).toBe("string");
    expect((r.result.summary ?? "").split("Playbook now").length - 1).toBe(1);
  });

  it("back onto the watching playbook: the way's lines come off and its reviews go on, no buy among them", async () => {
    const r = await move("LEADER_WATCH", "BASE_BREAKOUT");
    expect(r.refused).toBe(false);
    const now = (stored(r).triggers as Trigger[]).filter((t) => t.id !== "owner-1");
    expect(now.length).toBeGreaterThan(0);
    expect(now.every((t) => t.action === "REVIEW")).toBe(true);
  });

  it("a buy code can't price today is left off: the stock moves, and the reply names the line and why, as the Writer's save does", async () => {
    const r = await move("BASE_BREAKOUT", "LEADER_WATCH", null);
    expect(r.result.data?.ok).not.toBe(false);
    expect(stored(r).setupId).toBe("BASE_BREAKOUT");
    const now = stored(r).triggers as Trigger[];
    expect(now.some((t) => t.id.startsWith("leader_watch-"))).toBe(false);
    expect(now.some((t) => t.action === "ENTER")).toBe(false);
    const said = JSON.stringify(r.result);
    expect(said).toMatch(/W1 · .* not written: /);
    expect(said).toContain("$AXGN is on Base breakout with no buy line: the chart doesn't give its price today.");
  });

  // The fresh review: a playbook with two buys where one prices still has a buy line, so the reply doesn't say it has none.
  it("onto a playbook with two buys, one priced: the priced buy goes on and the reply doesn't say there is no buy line", async () => {
    const r = await move("COMPOUNDER_ACCUMULATION", "COMPOUNDER_WATCH", { ...CHART, base: null });
    expect(stored(r).setupId).toBe("COMPOUNDER_ACCUMULATION");
    expect((stored(r).triggers as Trigger[]).some((t) => t.action === "ENTER")).toBe(true);
    expect(JSON.stringify(r.result)).not.toContain("with no buy line");
  });

  it("the same playbook named again moves nothing", async () => {
    const r = await move("LEADER_WATCH", "LEADER_WATCH");
    expect((stored(r).triggers as Trigger[]).map((t) => t.id)).toEqual(linesOf("LEADER_WATCH").map((t) => t.id));
  });

  // The fresh review of 1.16-5: a move between trade playbooks, the way most of today's watches would move, with the
  // owner's "Agents can only tighten a stop or a Stop watching line" on (the account's default).
  it("between trade playbooks: the old Stop watching line comes off as the playbook's, the owner's setting on", async () => {
    const r = await move("BASE_BREAKOUT", "PEAD");
    const now = stored(r).triggers as Trigger[];
    expect(now.some((t) => t.id.startsWith("pead-"))).toBe(false);
    expect(triggerSentences(stored(r))).toContain("Stop watching if below $90 · only on the close");
    expect(activity(r).find((l) => l.startsWith("Playbook now"))).toMatch(/^Playbook now Base breakout, was Post-earnings drift: \d+ lines of the old playbook's came off; 3 lines of Base breakout's went on\.$/);
    expect(r.result.summary).not.toMatch(/Refused/);
  });

  it("counts only the playbook's lines as went on, beside the agent's own add in the same call", async () => {
    const own = { action: "REVIEW", predicate: { watch: "price", is: "above", value: "high52" }, rationale: "A new 52-week high: look." };
    const r = await move("BASE_BREAKOUT", "LEADER_WATCH", CHART, {}, { add: [own] });
    expect(activity(r).find((l) => l.startsWith("Playbook now"))).toMatch(/; 3 lines of Base breakout's went on\.$/);
  });

  it("an old line the agent also removes comes off once, with no line said to stay", async () => {
    const r = await move("BASE_BREAKOUT", "LEADER_WATCH", CHART, {}, { remove: [{ id: "leader_watch-0", reason: "Gone with the move." }] });
    const line = activity(r).find((l) => l.startsWith("Playbook now")) ?? "";
    expect(line).not.toMatch(/Still on it/);
    expect(r.result.summary).not.toMatch(/Refused/);
  });
});

describe("onto a playbook whose lines read the event date", () => {
  const readsEvent = (t: Trigger) => JSON.stringify(t.predicate).includes('"event"');
  it("on a stock with no date the stock moves, those lines stay off, and the reply names them and what puts them on", async () => {
    const r = await move("PRE_CATALYST", "LEADER_WATCH", CHART, { catalystDate: null });
    expect(r.result.data?.ok).not.toBe(false);
    expect(stored(r).setupId).toBe("PRE_CATALYST");
    expect((stored(r).triggers as Trigger[]).some(readsEvent)).toBe(false);
    expect(JSON.stringify(r.result)).toContain("it reads the event date, and the stock has none: once the date is set, put it on by its reference");
    expect(JSON.stringify(r.result)).toContain("with no buy line: its buy reads the event date, and the stock has none.");
  });

  it("on a stock with its date they go on", async () => {
    const r = await move("PRE_CATALYST", "LEADER_WATCH", CHART, { catalystDate: new Date("2027-01-21T00:00:00Z") });
    expect((stored(r).triggers as Trigger[]).some(readsEvent)).toBe(true);
  });
});

describe("the analyst's playbooks", () => {
  async function onList(to: string, setupIds: string[]) {
    return replayTool("edit-triggers", "editTriggers", {
      seed: {
        thesis: [thesisRow({ id: THESIS, ticker: "AXGN", status: "WATCHING", direction: "LONG", setupId: "LEADER_WATCH", analystId: REPLAY_ANALYST_ID, triggers: linesOf("LEADER_WATCH") })],
        agentConfig: [agentConfigRow({ setupIds })],
        account: [accountRow()],
      },
      args: { thesis_id: THESIS, setup_id: to },
      ctx: { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID },
      quotes: { AXGN: 100 },
      mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => CHART }) },
    });
  }

  it("a playbook off the analyst's list is refused, as the Writer's is: the setting, and the playbooks on it", async () => {
    const r = await onList("BASE_BREAKOUT", ["LEADER_WATCH", "MA_PULLBACK"]);
    expect(r.result.data?.ok).toBe(false);
    expect(r.result.summary).toBe("setup_id BASE_BREAKOUT: Your analyst's playbooks are MA_PULLBACK, LEADER_WATCH, NONE, the owner's Setups setting on the analyst; name one of them.");
    expect(stored(r).setupId).toBe("LEADER_WATCH");
  });

  it("one on the list moves the stock; with no list set, any playbook does", async () => {
    expect(stored(await onList("MA_PULLBACK", ["LEADER_WATCH", "MA_PULLBACK"])).setupId).toBe("MA_PULLBACK");
    expect(stored(await onList("BASE_BREAKOUT", [])).setupId).toBe("BASE_BREAKOUT");
  });
});
