/**
 * Every company's reports, past and coming, kept for the evening screen table
 * and for our stocks' next report dates (savedNextReports)
 * (review 5.9-1): Finnhub's market-wide earnings calendar, read through the
 * shared client (readCalendarRows, lib/market-data/earnings-calendar.ts) a
 * week at a time and stored in ReportResult.
 *
 * What the vendor serves (probed 2026-12-08): about one month back and months
 * ahead, at most 1,500 rows a call (it keeps the latest when cut). So a window
 * that comes back full is split in two, and the history grows from the first
 * fill: a report older than a month is only here if an earlier evening stored it.
 *
 * Each evening the window from a week before the newest stored past report (a
 * month back on the first fill) to REPORTS_AHEAD_DAYS ahead is read again and
 * written over what is stored for those dates, so a moved date or a late
 * result replaces the old row. A window that fails to read keeps its rows.
 */

import { prisma } from "@/lib/prisma";
import { readCalendarRows } from "@/lib/market-data/earnings-calendar";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";
import { daysBefore } from "@/lib/market-data/market-prices";
import type { ReportRow } from "@/lib/market-data/screen-row";

/** Finnhub's most rows in one reply. */
export const CALENDAR_CAP = 1_500;
/** How far ahead the next report is looked for: a quarter and some. */
export const REPORTS_AHEAD_DAYS = 100;
/** How far back the vendor serves on the first fill. */
export const VENDOR_HISTORY_DAYS = 30;
/** Days read at a time. */
export const WINDOW_DAYS = 7;
/** Reports kept: two years. */
export const REPORTS_KEPT_DAYS = 730;

const addDays = (date: string, n: number) => daysBefore(date, -n);

/** [from, to] in WINDOW_DAYS pieces, oldest first. */
export function windows(from: string, to: string, size = WINDOW_DAYS): [string, string][] {
  const out: [string, string][] = [];
  for (let a = from; a <= to; a = addDays(a, size)) {
    const b = addDays(a, size - 1);
    out.push([a, b < to ? b : to]);
  }
  return out;
}

/**
 * Every row in [from, to], splitting a window the vendor cut off at its cap
 * until each piece fits. Null when any read failed, or a single day still
 * comes back full (its earliest rows would be missing; the busiest day of a
 * season is about 600): the stored rows for it stay.
 */
export async function readWindow(
  from: string,
  to: string,
  read: (from: string, to: string) => Promise<{ rows: EarningsReport[]; failed: boolean }> = (f, t) => readCalendarRows({ from: f, to: t }),
): Promise<EarningsReport[] | null> {
  const got = await read(from, to);
  if (got.failed) return null;
  if (got.rows.length < CALENDAR_CAP) return got.rows;
  if (from === to) return null;
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
  const mid = addDays(from, Math.floor(days / 2));
  const [a, b] = [await readWindow(from, mid, read), await readWindow(addDays(mid, 1), to, read)];
  return a && b ? [...a, ...b] : null;
}

/** The newest stored report date on or before `today`, or null on the first fill. */
export async function newestStoredReport(today: string): Promise<string | null> {
  const row = await prisma.reportResult.findFirst({ where: { reportDate: { lte: today } }, orderBy: { reportDate: "desc" }, select: { reportDate: true } });
  return row?.reportDate ?? null;
}

/** Where tonight's read starts: a week before the newest stored past report, or as far back as the vendor serves. */
export function readFrom(today: string, newest: string | null): string {
  const floor = daysBefore(today, VENDOR_HISTORY_DAYS);
  if (!newest) return floor;
  const from = daysBefore(newest, 7);
  return from < floor ? floor : from;
}

/**
 * Write one window's rows over what is stored for its dates. One row per
 * symbol and date (the last wins). An empty reply writes nothing: a vendor
 * glitch never clears a past week it no longer serves.
 */
export async function saveWindow(from: string, to: string, rows: EarningsReport[]): Promise<number> {
  if (rows.length === 0) return 0;
  const bySymbolDate = new Map<string, EarningsReport>();
  for (const r of rows) if (r.reportDate >= from && r.reportDate <= to) bySymbolDate.set(`${r.symbol}|${r.reportDate}`, r);
  const data = [...bySymbolDate.values()].map((r) => ({
    symbol: r.symbol,
    reportDate: r.reportDate,
    hour: r.hour,
    epsActual: r.epsActual,
    epsEstimate: r.epsEstimate,
    revenueActual: r.revenueActual,
    revenueEstimate: r.revenueEstimate,
    quarter: r.quarter,
    year: r.year,
  }));
  await prisma.$transaction([
    prisma.reportResult.deleteMany({ where: { reportDate: { gte: from, lte: to } } }),
    prisma.reportResult.createMany({ data }),
  ]);
  return data.length;
}

/** Reports older than two years go. */
export async function pruneOldReports(today: string): Promise<number> {
  const { count } = await prisma.reportResult.deleteMany({ where: { reportDate: { lt: daysBefore(today, REPORTS_KEPT_DAYS) } } });
  return count;
}

/** Each symbol's next stored report on or after `from` (YYYY-MM-DD) with no result yet, by symbol; one with none stored isn't in the map. */
export async function savedNextReports(symbols: string[], from: string): Promise<Map<string, string>> {
  if (symbols.length === 0) return new Map();
  const rows = await prisma.reportResult.findMany({
    where: { symbol: { in: symbols }, reportDate: { gte: from }, epsActual: null },
    orderBy: { reportDate: "desc" },
    select: { symbol: true, reportDate: true },
  });
  // Latest first, so the earliest date is the one that stays.
  return new Map(rows.map((r) => [r.symbol, r.reportDate]));
}

/** Each symbol's stored reports. */
export async function reportsFor(symbols: string[]): Promise<Map<string, ReportRow[]>> {
  const out = new Map<string, ReportRow[]>();
  if (symbols.length === 0) return out;
  const rows = await prisma.reportResult.findMany({ where: { symbol: { in: symbols } } });
  for (const r of rows) {
    const list = out.get(r.symbol) ?? [];
    list.push(r);
    out.set(r.symbol, list);
  }
  return out;
}
