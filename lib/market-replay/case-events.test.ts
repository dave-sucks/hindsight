/**
 * The case set's drift and event cases run through their playbook's own test (gap g-case-events): each
 * carries its report day or its decision date, and the bars around it are saved
 * (__fixtures__/case-events-2026-12-07.json). Before, the replay had no report dates or event dates, so
 * the drift (PEAD) and the before-an-event (PRE_CATALYST) playbooks weren't tested at all.
 */
import fixture from "./__fixtures__/case-events-2026-12-07.json";
import { CASES, type CaseReport } from "./cases";
import { verdict, wholeMarket, WHO_BELONGS, type BelongsFacts } from "./belongs";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { reportDayOf, type DailyBar, type PriceStructure } from "@/lib/market-data/price-structure";

type Row = [string, number, number, number, number, number];
const toBars = (rows: Row[]): DailyBar[] => rows.map(([date, open, high, low, close, volume]) => ({ date, open, high, low, close, volume }));
const saved = fixture.cases as unknown as Record<string, { bars: Row[]; spy: Row[] }>;
const withEvents = CASES.filter((c) => c.event);

/** The facts a case's morning gives its playbook's test. */
function factsOf(id: string): BelongsFacts {
  const c = CASES.find((x) => x.id === id)!;
  const bars = toBars(saved[id].bars);
  return {
    chart: { price: bars[bars.length - 1].close } as PriceStructure,
    bars,
    spy: toBars(saved[id].spy),
    ...(c.event?.kind === "report" ? { reportDay: c.event.day } : {}),
    ...(c.event?.kind === "decision" ? { decisionDate: c.event.date } : {}),
  };
}

/** Which of the playbook's checked lines fail. */
const failing = (id: string) => {
  const c = CASES.find((x) => x.id === id)!;
  const f = factsOf(id);
  return (WHO_BELONGS[c.playbook!] ?? []).filter((k) => !k.pass(f)).map((k) => k.says);
};

describe("the drift and event cases carry what their playbook's test reads", () => {
  it("every drift or event case has its event, its bars saved, and its playbook", () => {
    expect(withEvents.map((c) => c.id).sort()).toEqual(Object.keys(saved).sort());
    for (const c of withEvents) expect(c.event!.kind === "report" ? c.playbook === "PEAD" : c.playbook === "PRE_CATALYST").toBe(true);
  });

  it("a report case's numbers are the ones the app reads off its bars (reportDayOf)", () => {
    for (const c of withEvents.filter((x) => x.event!.kind === "report")) {
      const e = c.event as CaseReport;
      const r = reportDayOf(toBars(saved[c.id].bars), { date: e.day, hour: "bmo" }, toBars(saved[c.id].spy))!;
      expect([c.id, r.date, Math.round(r.pct * 10) / 10, r.sessionsAgo + 1]).toEqual([c.id, e.day, e.changePct, e.session]);
      expect(r.volumeRatio!).toBeCloseTo(e.volumeRatio, 0);
      expect(r.spyPct!).toBeCloseTo(e.spyPct, 0);
    }
  });

  it("neither playbook runs on the whole market, which has no dated list of reports or decisions", () => {
    expect(wholeMarket("PEAD")).toBe(false);
    expect(wholeMarket("PRE_CATALYST")).toBe(false);
    expect(wholeMarket("MA_PULLBACK")).toBe(true);
  });
});

describe("each case through its playbook's test", () => {
  it("the drift buys pass every line the bars can decide", () => {
    for (const id of ["enph-2022-07-27-pead", "nvda-2023-05-30-ep", "celh-2023-08-09-pead", "nflx-2023-10-19-pead", "pltr-2025-02-04-pead"]) {
      expect([id, verdict(getSetup("PEAD")!, factsOf(id))]).toEqual([id, "passes"]);
    }
  });

  it("a beat the market sold fails on the report day: FIVE closed down 1.3% on a 5.7% gap, KEYS down 7.1%", () => {
    expect(failing("five-2026-09-10-stay-away")).toEqual(["Reported 1 to 3 trading days ago", "The report day"]);
    expect(failing("keys-2026-11-23-stay-away")).toEqual(["The report day"]);
  });

  it("NVDA, Aug 31, 2026 passes who belongs: what was wrong was the buy, under the report day's middle with its low broken", () => {
    expect(verdict(getSetup("PEAD")!, factsOf("nvda-2026-08-31-stay-away"))).toBe("passes");
    const c = CASES.find((x) => x.id === "nvda-2026-08-31-stay-away")!;
    const e = c.event as CaseReport;
    expect(c.chart.close).toBeLessThan((e.high + e.low) / 2);
    expect(c.price).toBeLessThan(e.low);
  });

  it("PANW, Nov 25, 2026, the buy-back on the fifth session, is outside the drift's 1-3 session window: the case and the playbook disagree", () => {
    expect(failing("panw-2026-11-25-buy")).toEqual(["Reported 1 to 3 trading days ago"]);
  });

  it("PRAX, Nov 27, 2026: an FDA decision set for Dec 27 is ahead of the day", () => {
    expect(verdict(getSetup("PRE_CATALYST")!, factsOf("prax-2026-11-27-buy"))).toBe("passes");
    expect(verdict(getSetup("PRE_CATALYST")!, { ...factsOf("prax-2026-11-27-buy"), decisionDate: "2026-11-20" })).toBe("fails");
  });

  it("with no report day, the drift's lines have no numbers rather than failing", () => {
    const { reportDay: _r, ...f } = factsOf("pltr-2025-02-04-pead");
    expect(verdict(getSetup("PEAD")!, f)).toBe("no numbers");
  });
});
