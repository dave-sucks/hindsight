/**
 * horizons-retired.replay.test.ts — the horizon label is retired (g-horizons,
 * Dec 4, 2026). The playbook says what it used to: when the stock is looked at
 * again (its look trigger) and whether the stock needs an event date (the
 * before-an-event playbook). The research's age is a date on the row, never a
 * verdict (the owner, Dec 8).
 *
 * Before: the Writer chose CATALYST / TRADE / TARGET / COMPOUNDER on every save,
 * beside the playbook. Two labels for one choice disagreed (a breakout saved
 * as COMPOUNDER kept a compounder's 90 days of research), and the event date
 * was required by the label, not by the playbook built on it.
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";

const NOW = new Date("2026-12-04T15:00:00Z");
const daysBefore = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const fakeNow = () => jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] });

const mint = {
  ticker: "DYN",
  company_name: "Dyne Therapeutics",
  direction: "LONG",
  setup_id: "PRE_CATALYST",
  reasoning_summary: "Dated binary; watch until a base forms above the range low.",
  core_belief: "DYNE-251 is approved by its PDUFA date on the FDA's accepted filing.",
  kpis: ["No refusal to file or clinical hold before the date.", "Cash runway past the decision."],
  conviction: "MEDIUM",
  conviction_rationale: "A clear dated event; the chart is not there yet.",
  source_kind: "WEB_SEARCH",
  source_rationale: "A before-an-event dispatch from the catalyst calendar.",
  current_price: 16.51,
  triggers: [{ predicate: { watch: "repeat", value: 30 }, action: "REVIEW", rationale: "Look again in 30 days for a base." }],
};

const save = (args: Record<string, unknown>) =>
  replayTool("record-thesis", "recordThesis", {
    seed: { agentConfig: [agentConfigRow({ setupIds: ["PRE_CATALYST", "COMPOUNDER_ACCUMULATION"] })], account: [accountRow()] },
    ctx: { runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID },
    args,
    quotes: { DYN: 16.51, V: 330 },
  });

describe("the Writer's save: the playbook, not a label", () => {
  it("the before-an-event playbook with no event date is refused, with the fix", async () => {
    const r = await save(mint);
    expect(r.db.store.thesis ?? []).toHaveLength(0);
    // Said of the fact, not one playbook (Dave, Dec 9): its triggers read the event date.
    expect(JSON.stringify(r.result)).toContain("This playbook's triggers read the event date");
  });

  it("with its date it lands, and nothing stores a horizon", async () => {
    const r = await save({ ...mint, catalyst_date: "2027-01-21T00:00:00.000Z" });
    expect(r.refusal).toBeNull();
    const row = (r.db.store.thesis as Array<Record<string, unknown>>)[0];
    expect(row).toMatchObject({ ticker: "DYN", setupId: "PRE_CATALYST", status: "WATCHING", holdDuration: "SWING" });
    expect(row).not.toHaveProperty("horizon");
  });

  it("another playbook needs no event date; a compounder's legacy hold label is POSITION", async () => {
    const r = await save({ ...mint, ticker: "V", company_name: "Visa", setup_id: "COMPOUNDER_ACCUMULATION", current_price: 330 });
    expect(r.refusal).toBeNull();
    expect((r.db.store.thesis as Array<Record<string, unknown>>)[0]).toMatchObject({ ticker: "V", setupId: "COMPOUNDER_ACCUMULATION", holdDuration: "POSITION", catalystDate: null });
  });

  it("a horizon sent from an old habit is not a field: it is dropped, not stored", async () => {
    const r = await save({ ...mint, catalyst_date: "2027-01-21T00:00:00.000Z", horizon: "TARGET" });
    expect(r.refusal).toBeNull();
    expect((r.db.store.thesis as Array<Record<string, unknown>>)[0]).not.toHaveProperty("horizon");
  });
});

describe("the company's filing fills a missing event date before the check, not after it (review of #1255)", () => {
  // DYN's 8-K on file says the FDA decides on 2027-01-21; the Writer names the before-an-event playbook and gives no date.
  const onFile = { kind: "PDUFA", eventDate: "2027-01-21", daysAway: 48, announcedDate: "2026-11-04", url: "https://www.sec.gov/dyn-8k", quote: "PDUFA target action date of January 21, 2027" };
  const decision = {
    direction: "LONG" as const, rationale: "A dated FDA decision; watch until a base forms above the range low.", setup_id: "PRE_CATALYST",
    company: "Dyne Therapeutics develops oligonucleotide therapies for muscle diseases, sold to neuromuscular specialists.",
    core_belief: mint.core_belief, kpis: mint.kpis, bull_case: ["Accepted filing.", "Clean safety."], bear_case: ["A refusal.", "Delay."],
    conviction: "MEDIUM" as const, conviction_rationale: mint.conviction_rationale, outlook: "BULLISH" as const, opinion: "Worth a half-size run-up trade if a base forms.",
  };

  it("the Writer's check passes it, the save is built with the filing's date and says where it came from, and record_thesis lands it", async () => {
    let built: { toolArgs: Record<string, unknown> } | null = null;
    let refused: string[] = [];
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
      const { validateThesisDecision } = await import("@/lib/agent/thesis-research/decision");
      const { buildWriterSaveCall, resolveEventDate } = await import("@/lib/agent/run-thesis-writer");
      const pull = { currentPrice: 16.51, catalystOnFile: onFile, priceStructure: null } as never;
      // Before the fix the check refused it here, so the filing never got to fill it.
      refused = validateThesisDecision(decision as never, { mode: "mint" }).errors;
      const v = validateThesisDecision(decision as never, { mode: "mint", eventDateOnFile: resolveEventDate({ setup_id: "PRE_CATALYST" }, pull).iso ?? null });
      expect(v.ok).toBe(true);
      built = buildWriterSaveCall({ childRunId: "run", analystId: REPLAY_ANALYST_ID, ticker: "DYN", mode: "mint", reason: "r" } as never, pull, v.decision!, null) as never;
    });
    jest.dontMock("@/lib/prisma");
    jest.dontMock("@/lib/inngest/client");
    expect(refused.join(" ")).toContain("catalyst_date: this playbook's triggers read the event date");
    expect(built!.toolArgs.catalyst_date).toBe("2027-01-21T00:00:00.000Z");
    expect(String(built!.toolArgs.reasoning_summary)).toContain("taken from the company's own filing");
    const r = await save(built!.toolArgs);
    expect(r.refusal).toBeNull();
    expect((r.db.store.thesis as Array<Record<string, unknown>>)[0]).toMatchObject({ ticker: "DYN", setupId: "PRE_CATALYST" });
    expect(((r.db.store.thesis as Array<Record<string, unknown>>)[0].catalystDate as Date).toISOString()).toBe("2027-01-21T00:00:00.000Z");
  });

  it("a PASS on the before-an-event playbook needs no date: it has no plan", async () => {
    const { validateThesisDecision } = await import("@/lib/agent/thesis-research/decision");
    expect(validateThesisDecision({ direction: "PASS", rationale: "The trial design can't win; passing on this one.", setup_id: "PRE_CATALYST" } as never, { mode: "mint" }).ok).toBe(true);
  });
});

describe("research age on the read: its date and days, the same for every playbook", () => {
  const stock = (id: string, ticker: string, status: string, setupId: string | null, age: number) =>
    thesisRow({ id, ticker, status, direction: "LONG", setupId, analystId: REPLAY_ANALYST_ID, researchUpdatedAt: daysBefore(age) });

  it("every stock's research says how many days ago it was written, and nothing about whether that is too old", async () => {
    fakeNow();
    try {
      const { result } = await replayTool("get-theses", "getTheses", {
        seed: {
          thesis: [
            stock("t_v", "V", "HOLDING", "COMPOUNDER_ACCUMULATION", 40),
            stock("t_ma", "MA", "WATCHING", "COMPOUNDER_ACCUMULATION", 40),
            stock("t_dyn", "DYN", "HOLDING", "PRE_CATALYST", 8),
            stock("t_iot", "IOT", "HOLDING", null, 31),
          ],
        } as never as Record<string, Row[]>,
        args: { detail: "full", tickers: ["V", "MA", "DYN", "IOT"] },
        ctx: { runMode: "MORNING_PLAN" },
        quotes: { V: 330, MA: 560, DYN: 16.5, IOT: 40 },
      });
      const theses = (result as unknown as { data: { theses: Array<{ ticker: string; researchAge: Record<string, unknown> }> } }).data.theses;
      const age = Object.fromEntries(theses.map((t) => [t.ticker, [t.researchAge.daysOld, Object.keys(t.researchAge).sort().join(",")]]));
      expect(age).toEqual({ V: [40, "daysOld,lastWrittenAt"], MA: [40, "daysOld,lastWrittenAt"], DYN: [8, "daysOld,lastWrittenAt"], IOT: [31, "daysOld,lastWrittenAt"] });
    } finally {
      jest.useRealTimers();
    }
  });
});
