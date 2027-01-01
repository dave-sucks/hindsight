const mockStored = jest.fn();
const mockTransaction = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: {
    reportResult: { deleteMany: (a: unknown) => ({ deleteMany: a }), createMany: (a: unknown) => ({ createMany: a }) },
    reportResultVersion: { findMany: (a: unknown) => mockStored(a), createMany: (a: unknown) => ({ versions: a }) },
    $transaction: (ops: unknown[]) => mockTransaction(ops),
  },
}));
import { CALENDAR_CAP, lastSeenBeforeReport, newVersions, readFrom, readWindow, saveWindow, windows, type ReportVersion } from "./report-results";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";

const rep = (symbol: string, reportDate: string): EarningsReport => ({
  symbol, reportDate, hour: null, epsActual: null, epsEstimate: null, surprisePct: null, revenueActual: null, revenueEstimate: null, quarter: null, year: null,
});

describe("windows", () => {
  it("cuts a range into weeks, the last one short", () => {
    expect(windows("2026-12-01", "2026-12-16")).toEqual([
      ["2026-12-01", "2026-12-07"],
      ["2026-12-08", "2026-12-14"],
      ["2026-12-15", "2026-12-16"],
    ]);
  });
});

describe("readWindow", () => {
  it("splits a window the vendor cut off at its cap until each piece fits", async () => {
    const asked: string[] = [];
    const read = async (from: string, to: string) => {
      asked.push(`${from}..${to}`);
      // 300 reports a day: a week is cut, two days fit.
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      const n = Math.min(CALENDAR_CAP, days * 300);
      return { rows: Array.from({ length: n }, (_, i) => rep(`S${i}`, from)), failed: false };
    };
    const rows = await readWindow("2026-11-02", "2026-11-08", read);
    expect(asked[0]).toBe("2026-11-02..2026-11-08");
    expect(rows!.length).toBe(7 * 300);
  });

  it("is null when a single day still comes back full", async () => {
    expect(await readWindow("2026-11-02", "2026-11-02", async () => ({ rows: Array.from({ length: CALENDAR_CAP }, (_, i) => rep(`S${i}`, "2026-11-02")), failed: false }))).toBeNull();
  });

  it("is null when any read failed, so a failed window keeps its stored rows", async () => {
    expect(await readWindow("2026-11-02", "2026-11-08", async () => ({ rows: [], failed: true }))).toBeNull();
  });
});

describe("readFrom", () => {
  it("starts a month back on the first fill, else a week before the newest stored report, never earlier than the vendor serves", () => {
    expect(readFrom("2026-12-08", null)).toBe("2026-11-08");
    expect(readFrom("2026-12-08", "2026-12-07")).toBe("2026-11-30");
    expect(readFrom("2026-12-08", "2026-10-01")).toBe("2026-11-08");
  });
});

const version = (seenAt: string, values: Partial<ReportVersion> = {}): ReportVersion => ({
  symbol: "SMMT", reportDate: "2026-12-10", seenAt, hour: "amc", epsActual: null, epsEstimate: 1, revenueActual: null, revenueEstimate: 100, quarter: 4, year: 2026, ...values,
});
// Tonight's row carries no evening of its own: newVersions stamps it.
const tonight = (values: Partial<ReportVersion> = {}) => version("", values);

describe("newVersions", () => {
  it("keeps a report the first time it is seen", () => {
    expect(newVersions([tonight()], [], "2026-12-01")).toEqual([version("2026-12-01")]);
  });

  it("adds nothing when the values are the latest version's", () => {
    expect(newVersions([tonight()], [version("2026-12-01")], "2026-12-02")).toEqual([]);
  });

  it("adds a version when an estimate changed, against the latest one and not an older one", () => {
    const stored = [version("2026-12-03", { epsEstimate: 1.1 }), version("2026-12-01")];
    expect(newVersions([tonight({ epsEstimate: 1.2 })], stored, "2026-12-04")).toEqual([version("2026-12-04", { epsEstimate: 1.2 })]);
    expect(newVersions([tonight({ epsEstimate: 1.1 })], stored, "2026-12-04")).toEqual([]);
    expect(newVersions([tonight()], stored, "2026-12-04")).toEqual([version("2026-12-04")]);
  });

  it("adds a version when the results arrive", () => {
    expect(newVersions([tonight({ epsActual: 1.3, revenueActual: 110 })], [version("2026-12-01")], "2026-12-10")).toEqual([
      version("2026-12-10", { epsActual: 1.3, revenueActual: 110 }),
    ]);
  });

  it("treats a moved report date as its own report", () => {
    expect(newVersions([tonight({ reportDate: "2026-12-11" })], [version("2026-12-01")], "2026-12-02")).toEqual([version("2026-12-02", { reportDate: "2026-12-11" })]);
  });
});

describe("saveWindow", () => {
  const report = (values: Partial<EarningsReport> = {}): EarningsReport => ({ ...rep("SMMT", "2026-12-10"), epsEstimate: 1, ...values });
  // A database double that keeps the versions each save appends.
  const kept: ReportVersion[] = [];
  beforeEach(() => {
    kept.length = 0;
    mockStored.mockReset().mockImplementation(async () => [...kept]);
    mockTransaction.mockReset().mockImplementation(async (ops: { versions?: { data: ReportVersion[]; skipDuplicates: boolean } }[]) => {
      for (const op of ops) if (op.versions) kept.push(...op.versions.data);
    });
  });

  it("writes no second version when the same evening is delivered twice", async () => {
    expect(await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01")).toBe(1);
    expect(await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01")).toBe(1);
    expect(kept.map((v) => [v.symbol, v.reportDate, v.seenAt, v.epsEstimate])).toEqual([["SMMT", "2026-12-10", "2026-12-01", 1]]);
    expect(mockStored).toHaveBeenCalledWith({ where: { reportDate: { gte: "2026-12-08", lte: "2026-12-14" } } });
  });

  it("appends a version beside the rewrite of the window, skipping one already kept for the evening", async () => {
    await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01");
    await saveWindow("2026-12-08", "2026-12-14", [report({ epsEstimate: 1.2 })], "2026-12-02");
    expect(kept.map((v) => [v.seenAt, v.epsEstimate])).toEqual([["2026-12-01", 1], ["2026-12-02", 1.2]]);
    const ops = mockTransaction.mock.calls[1][0];
    expect(ops).toHaveLength(3);
    expect(ops[0]).toEqual({ deleteMany: { where: { reportDate: { gte: "2026-12-08", lte: "2026-12-14" } } } });
    expect(ops[2].versions.skipDuplicates).toBe(true);
  });

  it("writes nothing on an empty reply", async () => {
    expect(await saveWindow("2026-12-08", "2026-12-14", [], "2026-12-01")).toBe(0);
    expect(mockStored).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

describe("lastSeenBeforeReport", () => {
  it("is the latest version seen before the report date with no result yet", () => {
    const versions = [
      version("2026-12-10", { epsActual: 1.3, revenueActual: 110 }),
      version("2026-12-09", { epsEstimate: 1.2 }),
      version("2026-12-01"),
    ];
    expect(lastSeenBeforeReport(versions)).toEqual(version("2026-12-09", { epsEstimate: 1.2 }));
  });

  it("leaves out a version seen on the report date or carrying a result", () => {
    expect(lastSeenBeforeReport([version("2026-12-10"), version("2026-12-09", { revenueActual: 110 })])).toBeNull();
  });

  it("is null when we never saw the report before it came", () => {
    expect(lastSeenBeforeReport([])).toBeNull();
  });
});
