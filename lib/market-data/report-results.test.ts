jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { CALENDAR_CAP, readFrom, readWindow, windows } from "./report-results";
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
