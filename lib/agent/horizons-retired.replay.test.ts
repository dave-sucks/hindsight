/**
 * horizons-retired.replay.test.ts — the horizon label is retired (g-horizons,
 * Dec 4, 2026). The playbook says what it used to: how old the research may
 * get (`researchAgeDays`, setups.ts) and whether the stock needs an event date
 * (the before-an-event playbook).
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
    expect(JSON.stringify(r.result)).toContain("The before-an-event playbook is built on a dated event");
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

describe("research age on the read: the playbook's number, the watch cap on top", () => {
  const stock = (id: string, ticker: string, status: string, setupId: string | null, age: number) =>
    thesisRow({ id, ticker, status, direction: "LONG", setupId, analystId: REPLAY_ANALYST_ID, researchUpdatedAt: daysBefore(age) });

  it("a held compounder at 40 days is fresh (90); the same on a watch is stale (35); a before-an-event holding at 8 days is stale (7); no playbook uses 30", async () => {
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
      const theses = (result as unknown as { data: { theses: Array<{ ticker: string; researchAge: { freshness: string; thresholdDays: number } }> } }).data.theses;
      const age = Object.fromEntries(theses.map((t) => [t.ticker, [t.researchAge.freshness, t.researchAge.thresholdDays]]));
      expect(age).toEqual({ V: ["fresh", 90], MA: ["stale", 35], DYN: ["stale", 7], IOT: ["stale", 30] });
    } finally {
      jest.useRealTimers();
    }
  });
});
