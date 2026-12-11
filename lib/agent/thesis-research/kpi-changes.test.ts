/**
 * A refresh goes through the old KPIs one by one (expert review gap
 * g-kpi-dropped): keep, strike with a reason, or add. The save compares the
 * old list with the new one, writes each strike as one Activity line, and
 * names a KPI that left with no reason; it never refuses a save.
 */
import { replayTool, thesisRow } from "@/lib/replay";
import { kpiLines } from "@/components/agent/sheets/thesis-timeline-utils";
import { kpiChanges, unexplainedKpiText } from "./kpi-changes";

const ARR = "Net new ARR: on track at $200M+ a quarter, broken under $180M. Read at each report.";
const NRR = "Net revenue retention: on track at 115%+, broken under 108%. Read at each report.";
const FCF = "Free cash flow margin: on track at 25%+, broken under 20%. Read at each report.";

describe("kpiChanges", () => {
  it("a kept line is neither struck nor dropped, whatever its spacing, case or closing period", () => {
    expect(kpiChanges([ARR, NRR], [ARR.toUpperCase().replace(/\.$/, ""), `  ${NRR} `], undefined)).toEqual({ struck: [], unexplained: [] });
  });

  // Dec 9, 2026, WDAY's refresh (Hindsight Issues ER-137): both lines kept with their reading relabelled were handed back as dropped,
  // and the Writer re-sent its whole decision to strike them "for clarity".
  it("a KPI with the same name and a new reading is the same KPI, updated: neither struck nor dropped", () => {
    const old = "Subscription revenue due over the next 12 months, growth from a year earlier: 12.3% in the October quarter. On track at 11% or more, broken under 10%.";
    const now = "Subscription revenue due over the next 12 months, growth from a year earlier: 12.3% in Q3 FY27, down from 14.2%. On track at 11% or more, broken under 10%.";
    expect(kpiChanges([old, ARR], [now, ARR.replace("$200M+", "$210M+ ($214M in Q3)")], [{ kpi: old, reason: "Rewritten to add the fiscal quarter label." }])).toEqual({ struck: [], unexplained: [] });
  });

  it("a KPI renamed is a different KPI: named when it leaves with no reason", () => {
    const old = "Financing for its customer: on track with no third guarantee.";
    expect(kpiChanges([old], ["Financing exposure: on track if the guarantees stay with two customers."], undefined).unexplained).toEqual([old]);
  });

  it("a struck line carries its reason in its old wording; one left out with none is named", () => {
    const out = kpiChanges([ARR, NRR, FCF], [NRR], [{ kpi: "Net new ARR", reason: "Missed: $185M in the October quarter." }]);
    expect(out.struck).toEqual([{ kpi: ARR, reason: "Missed: $185M in the October quarter." }]);
    expect(out.unexplained).toEqual([FCF]);
  });

  it("a strike with no reason is no strike", () => {
    expect(kpiChanges([ARR], [NRR], [{ kpi: ARR, reason: " " }]).unexplained).toEqual([ARR]);
  });

  it("a first write has nothing to compare", () => {
    expect(kpiChanges(null, [ARR], undefined)).toEqual({ struck: [], unexplained: [] });
    expect(unexplainedKpiText([])).toBeNull();
  });
});

describe("the save", () => {
  const stock = () => thesisRow({ id: "crm_watch", ticker: "CRM", status: "WATCHING", direction: "LONG", kpis: [ARR, NRR, FCF] });

  async function refresh(args: Record<string, unknown>, dryRun = false) {
    return replayTool("update-thesis", "updateThesis", {
      seed: { thesis: [stock()] },
      args: { thesis_id: "crm_watch", rationale: "Salesforce reported: ARR missed, retention held and cash flow beat.", ...args },
      ctx: { runMode: "THESIS_WRITER", ...(dryRun ? { dryRun: true } : {}) },
      quotes: { CRM: 250 },
    });
  }

  it("writes each strike and each unexplained drop on the stock's row, and still saves the new list", async () => {
    const { refusal, result, db } = await refresh({
      kpis: [NRR, "Agentforce paid deals: on track at 5,000+ by the April report, broken under 3,000."],
      kpis_struck: [{ kpi: ARR, reason: "Missed: $185M in the October quarter." }],
    });
    expect(refusal).toBeNull();
    expect((db.store.thesis[0] as { kpis: string[] }).kpis).toHaveLength(2);
    const row = db.store.thesisUpdate.at(-1) as { fieldChanges: Record<string, { to: unknown }> };
    expect(row.fieldChanges.kpisStruck.to).toEqual([{ kpi: ARR, reason: "Missed: $185M in the October quarter." }]);
    expect(row.fieldChanges.kpisDropped.to).toEqual([FCF]);
    expect((result.data as { kpis_dropped_without_reason?: string[] }).kpis_dropped_without_reason).toEqual([FCF]);
    expect(result.summary).toContain("not in the new list, with no reason");
    // One Activity line each, a title.
    expect(kpiLines({ fieldChanges: row.fieldChanges } as never).map((c) => c.text)).toEqual([
      `KPI struck: ${ARR} — Missed: $185M in the October quarter.`,
      `KPI dropped, no reason given: ${FCF}`,
    ]);
  });

  it("the check-only call names a drop with no reason, and says it would save", async () => {
    const { result } = await refresh({ kpis: [NRR] }, true);
    const data = result.data as { dry_run?: boolean; kpis_dropped_without_reason?: string[]; kpis_note?: string };
    expect(data.dry_run).toBe(true);
    expect(data.kpis_dropped_without_reason).toEqual([ARR, FCF]);
    expect(data.kpis_note).toMatch(/^2 KPIs from the last thesis are not in the new list/);
  });

  it("a refresh that keeps every KPI writes no KPI line", async () => {
    const { db } = await refresh({ kpis: [ARR, NRR, FCF] });
    const fc = (db.store.thesisUpdate.at(-1) as { fieldChanges?: Record<string, unknown> } | undefined)?.fieldChanges ?? {};
    expect(fc.kpisStruck).toBeUndefined();
    expect(fc.kpisDropped).toBeUndefined();
  });
});

describe("submit_thesis saves and names the dropped KPIs in its reply (ER-149)", () => {
  it("saves the first time, with no hand-back, and says which KPIs left with no reason", async () => {
    let makeSubmit!: typeof import("@/lib/agent/run-thesis-writer").makeSubmitThesisTool;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
      ({ makeSubmitThesisTool: makeSubmit } = await import("@/lib/agent/run-thesis-writer"));
    });
    const note = unexplainedKpiText([FCF])!;
    const onAccept = jest.fn();
    const tool = makeSubmit({
      ticker: "CRM",
      validate: { mode: "refresh", existingStatus: "WATCHING", currentPrice: 250 },
      check: async () => ({ thesisId: null, wouldSave: true, error: null, fixable: false, kpisNote: note }),
      save: async (d) => ({ saved: true, thesisId: "thesis_crm", decision: d, reply: "$CRM's triggers now:\n(none)", savedWithout: [], kpisNote: note }),
      onAttempt: () => 1,
      onAccept,
    }) as unknown as { execute: (raw: unknown) => Promise<{ accepted: boolean; errors?: string[]; kpis_dropped?: string; stock_now?: string }> };
    const decision = {
      direction: "LONG",
      rationale: "Salesforce reported: ARR missed, retention held.",
      horizon: "TARGET",
      company: "Salesforce sells customer software to businesses.",
      core_belief: "Its customers keep paying more each year.",
      outlook: "NEUTRAL",
      opinion: "Fairly priced after the report.",
      kpis: [NRR, ARR],
      bull_case: ["Retention held at 116% [STRUCTURED:metrics].", "Cash flow margin rose to 31% [STRUCTURED:metrics]."],
      bear_case: ["ARR growth slowed; watch the April report [STRUCTURED:metrics].", "Seat counts fell 2%; watch the next report [STRUCTURED:metrics]."],
      conviction: "MEDIUM",
      conviction_rationale: "Retention held; ARR missed.",
      setup_id: "COMPOUNDER",
    };
    const first = await tool.execute(decision);
    expect(first.accepted).toBe(true);
    expect(first.kpis_dropped).toContain(note);
    expect(first.stock_now).toContain("$CRM's triggers now:");
    expect(onAccept).toHaveBeenCalledTimes(1);
  });
});
