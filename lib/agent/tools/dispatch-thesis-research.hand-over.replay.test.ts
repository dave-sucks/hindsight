/**
 * A watch handed to the analyst whose trade it is (hub row 1.16-8). PANW's
 * Dec 3 gap was a Tech Leaders trade sitting on a PEAD Specialist watch, and
 * no run could hand it over: a run could send a stock only to its own analyst.
 * Now the run that sees it names the other analyst, by its name, and stops
 * its own watch. The receiving analyst's own settings are the hard stops on a
 * stock new to it: it is on, and the stock is in its universe.
 */
import { replayTool, agentConfigRow, thesisRow, REPLAY_ACCOUNT_ID, type Row } from "@/lib/replay";

const PEAD = "cmnhxpjio000004jvox6kl6c7";
const TECH = "tech_leaders_id";
const RUN = "trigger_run_panw_2026_12_03";
const WATCH = "panw_watch";

const run = { id: RUN, accountId: REPLAY_ACCOUNT_ID, status: "RUNNING", mode: "INTRADAY_TACTICAL", agentConfigId: PEAD, parameters: {}, startedAt: new Date("2026-12-03T15:00:00Z"), completedAt: null };
const BRIEF = "PANW gapped up 9% on 3x volume after its report and held the gap all day: a gap that held, Tech Leaders' trade, not a drift on a PEAD watch.";

const handOver = async (tech: Row = {}, args: Record<string, unknown> = {}) => {
  const r = await replayTool("dispatch-thesis-research", "dispatchThesisResearch", {
    seed: {
      agentConfig: [
        agentConfigRow({ id: PEAD, name: "PEAD Specialist", tradingEnvironment: "LIVE", createdAt: new Date("2026-04-02") }),
        agentConfigRow({ id: TECH, name: "Tech Leaders", tradingEnvironment: "LIVE", createdAt: new Date("2026-11-01"), ...tech }),
      ],
      researchRun: [run],
      thesis: [thesisRow({ id: WATCH, ticker: "PANW", status: "WATCHING", analystId: PEAD })],
    },
    args: { analyst_id: "Tech Leaders", brief: BRIEF, ...args },
    ctx: { runId: RUN, analystId: PEAD, runMode: "INTRADAY_TACTICAL", runEnvironment: "LIVE", runStock: { ticker: "PANW", thesisId: WATCH, triggerId: "" } },
    mocks: { "@/lib/market-data/sec-filings": () => ({ fetchBookFilings: async () => ({ byTicker: new Map() }) }) },
  });
  const writers = r.db.store.researchRun.filter((x) => x.mode === "THESIS_WRITER");
  return { r, writer: writers[0], writers };
};

describe("a watch handed to another analyst", () => {
  it("the trigger run names the analyst whose trade it is: a Writer starts for that analyst, new research on the stock", async () => {
    const { r, writer } = await handOver();
    expect(r.crashed).toBe(false);
    expect(r.result.summary).toMatch(/^Dispatched thesis-writer for \$PANW \(mint\)/);
    expect(writer).toMatchObject({ agentConfigId: TECH, parentRunId: RUN, environment: "LIVE" });
    expect(writer.parameters).toMatchObject({ ticker: "PANW", mode: "mint", existingThesisId: null });
  });

  it("left out, the stock goes to the run's own analyst, as before", async () => {
    const { writer } = await handOver({}, { analyst_id: undefined });
    expect(writer).toMatchObject({ agentConfigId: PEAD });
    expect(writer.parameters).toMatchObject({ mode: "refresh", existingThesisId: WATCH });
  });

  it("an analyst the owner paused starts no new stock: refused, with what to do instead", async () => {
    const { r, writers } = await handOver({ enabled: false });
    expect(r.result.summary).toBe("Dispatch refused for $PANW: Tech Leaders is paused by the owner, so it starts no new stock. Send $PANW to an analyst that is on, or leave it.");
    expect(writers).toHaveLength(0);
  });

  it("a stock outside the analyst's universe is refused, naming the setting", async () => {
    const { r, writers } = await handOver({ exclusionList: ["PANW"] });
    expect(r.result.summary).toBe("Dispatch refused for $PANW: $PANW is outside the universe the owner set for Tech Leaders ($PANW is on the exclusion list). Send it to an analyst whose universe has it, or leave it.");
    expect(writers).toHaveLength(0);
  });

  it("a stock the analyst already watches passes its universe, as everywhere: its thesis is refreshed", async () => {
    const r = await replayTool("dispatch-thesis-research", "dispatchThesisResearch", {
      seed: {
        agentConfig: [
          agentConfigRow({ id: PEAD, name: "PEAD Specialist", tradingEnvironment: "LIVE" }),
          agentConfigRow({ id: TECH, name: "Tech Leaders", tradingEnvironment: "LIVE", exclusionList: [], sectors: ["Energy"] }),
        ],
        researchRun: [run],
        thesis: [thesisRow({ id: WATCH, ticker: "PANW", status: "WATCHING", analystId: PEAD }), thesisRow({ id: "tech_panw", ticker: "PANW", status: "WATCHING", analystId: TECH })],
      },
      args: { analyst_id: "tech leaders", brief: BRIEF },
      ctx: { runId: RUN, analystId: PEAD, runMode: "INTRADAY_TACTICAL", runEnvironment: "LIVE", runStock: { ticker: "PANW", thesisId: WATCH, triggerId: "" } },
      mocks: { "@/lib/market-data/sec-filings": () => ({ fetchBookFilings: async () => ({ byTicker: new Map() }) }) },
    });
    const writer = r.db.store.researchRun.find((x) => x.mode === "THESIS_WRITER");
    expect(writer).toMatchObject({ agentConfigId: TECH });
    expect(writer!.parameters).toMatchObject({ mode: "refresh", existingThesisId: "tech_panw" });
  });
});
