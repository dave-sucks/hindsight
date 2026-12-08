/**
 * The Theses tab's rows from plain query results: one per thesis written, its
 * first answer (stored on its CREATED line, else read from its status), who
 * asked for it (from the run it was written under, a discovery pick through
 * the Writer run it was sent to), where its stock stands now in its analyst's
 * chain, and its grade against the S&P from the stored bars.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { getThesisStatusDisplay } from "@/lib/thesis-status";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { buildTheses, firstAnswerOf, sourceOf, stateOf, type Bars, type RunOf, type ThesesRaw, type ThesisRow } from "./theses";

const at = (iso: string) => new Date(iso);
const run = (id: string, mode: string, parentMode: string | null = null, source = "AGENT"): RunOf => ({ id, mode, source, parentMode });
const thesis = (t: Partial<ThesisRow> & Pick<ThesisRow, "id" | "ticker" | "status" | "createdAt">): ThesisRow => ({
  retiredReason: null, analystId: "a1", run: run(`run-${t.id}`, "MORNING_PLAN"), createdAs: null, ...t,
});

const raw: ThesesRaw = {
  analysts: [{ id: "a1", name: "Tech Leaders" }, { id: "a2", name: "Biotech" }],
  theses: [
    // MU: a watch from chat, replaced by a newer watch, bought, sold.
    thesis({ id: "mu1", ticker: "MU", status: "RETIRED", retiredReason: "REPLACED", createdAt: at("2026-10-01T15:00:00Z"), run: run("w-mu", "THESIS_WRITER", "PRINCIPAL_CHAT"), createdAs: "WATCHING" }),
    thesis({ id: "mu2", ticker: "MU", status: "RETIRED", retiredReason: "SOLD", createdAt: at("2026-10-20T15:00:00Z") }),
    // DOCU: a pass from an older line with no status on it.
    thesis({ id: "docu", ticker: "DOCU", status: "PASSED", createdAt: at("2026-11-02T15:00:00Z"), run: run("chat-1", "PRINCIPAL_CHAT", null, "MANUAL") }),
    // IOT: a pick sent to a Writer run, watched, then stopped.
    thesis({ id: "iot", ticker: "IOT", status: "RETIRED", retiredReason: "DROPPED", createdAt: at("2026-11-10T15:00:00Z"), run: run("writer-1", "THESIS_WRITER", "DISCOVERY"), createdAs: "WATCHING" }),
    // GEV: Tech Leaders passed (stored), then watched it from a trigger run; Biotech watched it on its own.
    thesis({ id: "gev1", ticker: "GEV", status: "PASSED", createdAt: at("2026-11-20T15:00:00Z"), createdAs: "PASSED", run: run("w-g", "THESIS_WRITER", "INTRADAY_TACTICAL") }),
    thesis({ id: "gev2", ticker: "GEV", status: "WATCHING", createdAt: at("2026-11-24T15:00:00Z"), run: run("w-y", "THESIS_WRITER", null, "USER") }),
    thesis({ id: "gev3", ticker: "gev", status: "WATCHING", createdAt: at("2026-11-21T15:00:00Z"), analystId: "a2", run: run("seed", "BUILDER_SEED", null, "BUILDER") }),
  ],
  positions: [
    { analystId: "a1", symbol: "MU", openedAt: at("2026-10-25T15:00:00Z") },
    // Another analyst's buy, and one before the thesis, are not this thesis's.
    { analystId: "a2", symbol: "DOCU", openedAt: at("2026-11-05T15:00:00Z") },
    { analystId: "a1", symbol: "GEV", openedAt: at("2026-11-22T15:00:00Z") },
  ],
  picks: [
    { agent: "discovery_earnings_winners", writerRunId: "writer-1", createdAt: at("2026-11-10T14:00:00Z") },
    { agent: "a-later-agent", writerRunId: "writer-1", createdAt: at("2026-11-10T14:30:00Z") },
    { agent: "discovery_earnings_winners", writerRunId: null, createdAt: at("2026-11-02T14:00:00Z") },
  ],
};
const noBars: Bars = { byTicker: new Map(), spy: [] };

describe("buildTheses", () => {
  const rows = buildTheses(raw, noBars);
  const row = (id: string) => rows.find((r) => r.thesisId === id);

  it("makes one row per thesis written", () => {
    expect(rows.map((r) => r.thesisId)).toEqual(["mu1", "mu2", "docu", "iot", "gev1", "gev2", "gev3"]);
    expect(row("gev3")).toMatchObject({ ticker: "GEV", analyst: "Biotech", date: "2026-11-21" });
  });

  it("reads the first answer off the CREATED line, else the thesis's status", () => {
    expect(row("mu1")).toMatchObject({ firstAnswer: "Watch", answerStored: true });
    expect(row("gev1")).toMatchObject({ firstAnswer: "Pass", answerStored: true });
    expect(row("docu")).toMatchObject({ firstAnswer: "Pass", answerStored: false });
    expect(row("mu2")).toMatchObject({ firstAnswer: "Watch", answerStored: false });
  });

  it("says where the stock stands now: the newest thesis in its analyst's chain", () => {
    expect(row("mu1")).toMatchObject({ statusNow: getThesisStatusDisplay("RETIRED", "SOLD").label, state: "sold", newestId: "mu2" });
    // Each analyst's GEV is its own chain.
    expect(row("gev1")).toMatchObject({ state: "watching", newestId: "gev2" });
    expect(row("gev3")).toMatchObject({ state: "watching", newestId: "gev3" });
  });

  it("judges bought and stopped on the chain after the thesis was written", () => {
    expect(row("mu1")?.bought).toBe(true);
    expect(row("docu")?.bought).toBe(false);
    expect(row("gev1")?.bought).toBe(true);
    expect(row("gev2")?.bought).toBe(false);
    expect(row("iot")?.stopped).toBe(true);
    expect(row("mu1")?.stopped).toBe(false);
  });

  it("says who asked, from the run it was written under", () => {
    expect(Object.fromEntries(rows.map((r) => [r.thesisId, r.source]))).toEqual({
      mu1: "Your chat", mu2: "Morning run", docu: "Your chat", iot: "Earnings winners", gev1: "Trigger run", gev2: "You (Send to agent)", gev3: "You (added)",
    });
    expect(rows.filter((r) => r.discoveryAgent).map((r) => r.thesisId)).toEqual(["iot"]);
  });
});

describe("sourceOf", () => {
  it("names a pick's agent first, then the Writer's sender, then the run's own kind", () => {
    expect(sourceOf(run("w", "THESIS_WRITER", "MORNING_PLAN"), "Momentum Hunter")).toBe("Momentum Hunter");
    expect(sourceOf(run("w", "THESIS_WRITER", "PORTFOLIO_MANAGER"), null)).toBe("Portfolio Manager");
    expect(sourceOf(run("w", "THESIS_WRITER", "MORNING_PLAN"), null)).toBe("Morning run");
    expect(sourceOf(run("w", "THESIS_WRITER"), null)).toBe("Other");
    expect(sourceOf(run("w", "THESIS_WRITER", null, "USER"), null)).toBe("You (Send to agent)");
    expect(sourceOf(run("m", "MANUAL", null, "MANUAL"), null)).toBe("You (added)");
    expect(sourceOf(run("d", "DISCOVERY"), null)).toBe("Discovery");
    expect(sourceOf(run("x", "SOMETHING_NEW"), null)).toBe("Other");
  });
});

describe("firstAnswerOf and stateOf", () => {
  it("a stored WATCHING is a watch even when the stock was later passed", () => {
    expect(firstAnswerOf({ createdAs: "WATCHING", status: "PASSED" })).toEqual({ answer: "Watch", stored: true });
    expect(firstAnswerOf({ createdAs: null, status: "RETIRED" })).toEqual({ answer: "Watch", stored: false });
  });
  it("names each status once, a retired one by why", () => {
    expect([["WATCHING", null], ["HOLDING", null], ["PASSED", null], ["RETIRED", "DROPPED"], ["RETIRED", "SOLD"], ["RETIRED", "REPLACED"], ["RETIRED", "INVALIDATED"], ["PROMOTED", null]]
      .map(([s, r]) => stateOf(s as string, r))).toEqual(["watching", "holding", "passed", "stopped", "sold", "replaced", "replaced", "other"]);
  });
});

describe("the grade against the S&P, from the stored bars", () => {
  // Weekday sessions from Nov 10 (IOT's day): the stock up 1% a session, SPY flat.
  const sessions: string[] = [];
  for (let d = new Date("2026-11-10T12:00:00Z"); sessions.length < 30; d = new Date(d.getTime() + 86_400_000)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) sessions.push(d.toISOString().slice(0, 10));
  }
  const spy: DayBar[] = sessions.map((date) => ({ date, open: 500, close: 500 }));
  const iot: DayBar[] = sessions.map((date, i) => ({ date, open: 100 * 1.01 ** i, close: 100 * 1.01 ** (i + 1) }));
  const rows = buildTheses(raw, { byTicker: new Map([["IOT", iot]]), spy });

  it("grades a thesis at 5 and 20 sessions once they have passed, and not 60 before then", () => {
    const g = rows.find((r) => r.thesisId === "iot")?.grade;
    // Written at 10 AM: bought at the next session's open (Nov 11), sold at the 5th session's close.
    expect(g?.boughtOn).toBe("2026-11-11");
    const five = g?.horizons[5];
    expect(five?.status).toBe("graded");
    if (five?.status === "graded") expect(five.excess).toBeCloseTo(1.01 ** 5 - 1, 6);
    expect(g?.horizons[20].status).toBe("graded");
    expect(g?.horizons[60].status).toBe("not_yet");
  });

  it("has no price for a stock with no stored bars", () => {
    expect(rows.find((r) => r.thesisId === "docu")?.grade.horizons[5].status).toBe("no_price");
  });
});
