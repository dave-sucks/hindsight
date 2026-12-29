/**
 * The owner's Twin setting: a thesis the Writer creates for an analyst is also written for its twin, a paper analyst,
 * and from there each is its own. Through the Writer's real end (writerPersistPhase) and the real record_thesis and
 * update_thesis; stand-in stock and prices.
 */
import { agentConfigRow, accountRow, positionRow, replayRead, thesisRow, thesisUpdateRow, REPLAY_ACCOUNT_ID, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { writerPersistPhase } from "@/lib/agent/run-thesis-writer";

const TWIN = "an_twin";
const RUN = "writer_run";
const WORDS = "Alpha beat and raised, and the price hasn't caught up. I'm watching for the pullback.";
const REPORT = "2026-12-20";

const trigger = (id: string, action: string, predicate: object, over: object = {}) => ({ id, action, predicate, rationale: `Why ${id}.`, fireMode: "ASK_NOW", source: "AGENT", ...over });
// Two buys of one kind (either side of the price), a filing's stored shape, and a report already fired for.
const TRIGGERS = [
  trigger("buy-low", "ENTER", { watch: "price", is: "below", value: 95 }, { playbook: "WATCH" }),
  trigger("buy-lower", "ENTER", { watch: "price", is: "below", value: 90 }),
  trigger("after-report", "REVIEW", { watch: "report", is: "after", value: 1 }, { firedReports: [REPORT], lastFiredAt: "2026-12-28T15:00:00Z" }),
  trigger("files", "REVIEW", { watch: "filing", variable: "tier:MATERIAL" }),
  trigger("drop", "STOP_WATCHING", { watch: "price", is: "below", value: 80 }),
];

const made = (over: Row = {}) =>
  thesisRow({
    id: "t_live", ticker: "AAA", status: "WATCHING", direction: "LONG", setupId: "PEAD", triggers: TRIGGERS, researchRunId: RUN, company: "Alpha sells software.",
    outlook: "BULLISH", outlookReason: "The opinion.", conviction: "HIGH", convictionRationale: "The evidence.", sourceKind: "WEB_SEARCH", sourceRationale: "Discovery found it.", ...over,
  } as never);
const WRITTEN = thesisUpdateRow({ id: "u_created", thesisId: "t_live", type: "CREATED", rationale: WORDS, runId: RUN });

async function end(o: { thesis?: Row; more?: Row[]; lines?: Row[]; twin?: Row; twinAnalystId?: string | null } = {}) {
  const out = await replayRead<{ status: string }>(
    "../run-thesis-writer",
    "writerPersistPhase",
    (persist) =>
      (persist as unknown as typeof writerPersistPhase)(
        { childRunId: RUN, analystId: REPLAY_ANALYST_ID, ticker: "AAA", mode: "mint", reason: "Discovery found it." },
        { ok: true, calls: [] },
        { ok: true, noteText: "", decision: null, threadMessages: [], userPrompt: "", thesisId: "t_live", stepCount: 1, toolCallCount: 1, submitAttempts: 1, sectionCount: 0 },
        Date.now(),
      ),
    {
      quotes: { AAA: 100 },
      seed: {
        account: [accountRow()],
        agentConfig: [
          agentConfigRow({ id: REPLAY_ANALYST_ID, name: "Drift", tradingEnvironment: "LIVE", twinAnalystId: o.twinAnalystId === undefined ? TWIN : o.twinAnalystId }),
          // Its own playbooks and its own twin: neither is asked.
          agentConfigRow({ id: TWIN, name: "Drift on paper", setupIds: ["PRE_CATALYST"], twinAnalystId: REPLAY_ANALYST_ID, ...o.twin }),
        ],
        researchRun: [{ id: RUN, accountId: REPLAY_ACCOUNT_ID, agentConfigId: REPLAY_ANALYST_ID, mode: "THESIS_WRITER", status: "RUNNING", parameters: {}, startedAt: new Date(), completedAt: null }],
        thesis: [o.thesis ?? made(), ...(o.more ?? [])],
        thesisUpdate: [WRITTEN, ...(o.lines ?? [])],
      } as never,
      mocks: { "@/lib/actions/api-keys.actions": () => ({ resolveAlpacaCredentials: async () => null }) },
    },
  );
  const { store } = out.db;
  return {
    status: out.result.ok ? out.result.data.status : out.result.error,
    theses: store.thesis,
    twins: store.thesis.filter((t) => t.researchRunId === `manual-${TWIN}`),
    lines: store.thesisUpdate,
    said: (store.runEvent ?? []).filter((e) => e.title === "Twin").map((e) => String(e.message)),
  };
}

type T = { id: string; action: string; predicate: { value?: number }; playbook?: string; firedReports?: string[]; lastFiredAt?: string };

describe("a thesis the Writer creates for an analyst with a twin", () => {
  it("is written for the twin too: the same words, playbook and triggers, all of them", async () => {
    const r = await end();
    expect(r.status).toBe("COMPLETE");
    expect(r.said).toEqual(["Also written for Drift on paper."]);
    expect(r.twins).toHaveLength(1);
    const [live] = r.theses;
    for (const k of ["ticker", "status", "direction", "setupId", "coreBelief", "kpis", "company", "bearCase", "outlook", "outlookReason", "conviction", "convictionRationale", "sourceKind", "sourceRationale"]) {
      expect([k, r.twins[0][k]]).toEqual([k, live[k]]);
    }
    expect(r.lines.find((u) => u.thesisId === r.twins[0].id && u.type === "CREATED")).toMatchObject({ rationale: WORDS });

    const triggers = r.twins[0].triggers as T[];
    const plain = (ts: readonly T[]) => ts.map((t) => JSON.stringify([t.action, t.predicate, t.playbook ?? null, t.firedReports ?? null])).sort();
    expect(plain(triggers)).toEqual(plain(TRIGGERS as never));
    // Its own from here: its own ids, and nothing fired yet but the report already answered.
    expect(triggers.filter((t) => TRIGGERS.some((x) => x.id === t.id) || t.lastFiredAt)).toEqual([]);
  });

  it("leaves the analyst's own thesis as it was, and isn't copied on to the twin's own twin", async () => {
    const r = await end();
    expect(r.theses[0]).toMatchObject({ id: "t_live", triggers: TRIGGERS, status: "WATCHING" });
    expect(r.theses).toHaveLength(2);
  });

  it("a pass is written as a pass", async () => {
    const r = await end({ thesis: made({ status: "PASSED", direction: null, triggers: [], setupId: null, conviction: null, convictionRationale: null, outlook: null, outlookReason: null }) });
    expect(r.twins).toHaveLength(1);
    expect(r.twins[0]).toMatchObject({ status: "PASSED", direction: null, triggers: [] });
  });
});

describe("nothing is written for the twin", () => {
  const none = async (o: Parameters<typeof end>[0]) => {
    const r = await end(o);
    expect(r.status).toBe("COMPLETE");
    expect(r.twins).toEqual([]);
    return r.said;
  };

  it("with no twin set", async () => {
    expect(await none({ twinAnalystId: null })).toEqual([]);
  });

  it("when this run created no thesis: a refresh, or a pass looked at again", async () => {
    expect(await none({ thesis: made({ researchRunId: "an_older_run" }) })).toEqual([]);
  });

  it("when it already has a thesis on the stock, which stays its own; a retried save writes no second one", async () => {
    const its = thesisRow({ id: "t_twin", ticker: "AAA", status: "WATCHING", analystId: TWIN });
    expect(await none({ more: [its] })).toEqual(["Drift on paper already has a thesis on $AAA, which stays as it is."]);
  });

  it("when the owner has it paused, or excludes the stock: the run says which", async () => {
    expect((await none({ twin: { enabled: false } }))[0]).toMatch(/^Not written for Drift on paper: Drift on paper is paused by the owner/);
    expect((await none({ twin: { exclusionList: ["AAA"] } }))[0]).toMatch(/outside the universe the owner set for Drift on paper/);
  });

  it("when it sold the stock in the last two weeks and the thesis buys at or above that price: nobody answers for it", async () => {
    const closedAt = new Date(Date.now() - 3 * 86_400_000);
    const sold = thesisRow({ id: "t_sold", ticker: "AAA", status: "RETIRED", retiredReason: "SOLD", closedAt, analystId: TWIN });
    const at = (priceAtTime: number) => [thesisUpdateRow({ id: "u_sold", thesisId: "t_sold", type: "CLOSED", priceAtTime })];
    expect(await none({ more: [sold], lines: at(88) })).toEqual([`Not written for Drift on paper: it sold $AAA on ${closedAt.toISOString().slice(0, 10)} at $88.00, and this thesis buys at or above that price.`]);
    expect((await end({ more: [sold], lines: at(120) })).twins).toHaveLength(1);
  });

  it("when it no longer trades on Paper", async () => {
    expect(await none({ twin: { tradingEnvironment: "LIVE" } })).toEqual([]);
  });
});

describe("one stock under two analysts, on Live and on Paper", () => {
  it("a line on the Live analyst's stock keeps its own shares, not the newer Paper ones", async () => {
    const { replayTool } = await import("@/lib/replay");
    const held = (id: string, analystId: string, environment: string, quantity: number, createdAt: string) => positionRow({ id, symbol: "AAA", analystId, environment, quantity, avgCost: 50, status: "OPEN", createdAt: new Date(createdAt) });
    const r = await replayTool("write-note", "writeNoteTool", {
      seed: {
        thesis: [thesisRow({ id: "t_live", ticker: "AAA", status: "HOLDING" })],
        position: [held("p_live", REPLAY_ANALYST_ID, "LIVE", 10, "2026-12-01"), held("p_twin", TWIN, "PAPER", 77, "2026-12-20")],
      },
      ctx: { runMode: "PRINCIPAL_CHAT", analystId: undefined },
      args: { thesis_id: "t_live", note: "Holding through the report." },
      quotes: { AAA: 100 },
    });
    expect((r.db.store.thesisUpdate as Row[]).find((u) => u.type === "NOTE")).toMatchObject({ thesisId: "t_live", positionAtTime: { qty: 10 } });
  });
});
