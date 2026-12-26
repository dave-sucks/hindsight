/**
 * The page's research rows from plain query results: one per thesis written,
 * its first answer (stored on its CREATED line, else read from its status),
 * who asked for it (from the run it was written under, a discovery pick
 * through the Writer run it was sent to), and where its stock stands now in
 * its analyst's chain.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { getThesisStatusDisplay } from "@/lib/thesis-status";
import { buildTheses, firstAnswerOf, sourceOf, type RunOf, type ThesesRaw, type ThesisRow } from "./theses";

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
  picks: [
    { agent: "discovery_earnings_winners", writerRunId: "writer-1", createdAt: at("2026-11-10T14:00:00Z") },
    { agent: "a-later-agent", writerRunId: "writer-1", createdAt: at("2026-11-10T14:30:00Z") },
    { agent: "discovery_earnings_winners", writerRunId: null, createdAt: at("2026-11-02T14:00:00Z") },
  ],
};

describe("buildTheses", () => {
  const rows = buildTheses(raw);
  const row = (id: string) => rows.find((r) => r.thesisId === id);

  it("makes one row per thesis written", () => {
    expect(rows.map((r) => r.thesisId)).toEqual(["mu1", "mu2", "docu", "iot", "gev1", "gev2", "gev3"]);
    expect(row("gev3")).toMatchObject({ ticker: "GEV", analyst: "Biotech", date: "2026-11-21" });
  });

  it("reads the first answer off the CREATED line, else the thesis's status", () => {
    expect(row("mu1")).toMatchObject({ firstAnswer: "Watch" });
    expect(row("gev1")).toMatchObject({ firstAnswer: "Pass" });
    expect(row("docu")).toMatchObject({ firstAnswer: "Pass" });
    expect(row("mu2")).toMatchObject({ firstAnswer: "Watch" });
  });

  it("says where the stock stands now: the newest thesis in its analyst's chain", () => {
    const watching = getThesisStatusDisplay("WATCHING", null).label;
    expect(row("mu1")?.statusNow).toBe(getThesisStatusDisplay("RETIRED", "SOLD").label);
    // Each analyst's GEV is its own chain.
    expect([row("gev1")?.statusNow, row("gev3")?.statusNow]).toEqual([watching, watching]);
  });

  it("says who asked, from the run it was written under", () => {
    expect(Object.fromEntries(rows.map((r) => [r.thesisId, r.source]))).toEqual({
      mu1: "Your chat", mu2: "Morning run", docu: "Your chat", iot: "Earnings winners", gev1: "Trigger run", gev2: "You (Send to agent)", gev3: "You (added)",
    });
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

it("reads a stored WATCHING as a watch even when the stock was later passed", () => {
  expect(firstAnswerOf({ createdAs: "WATCHING", status: "PASSED" })).toBe("Watch");
  expect(firstAnswerOf({ createdAs: null, status: "RETIRED" })).toBe("Watch");
});
