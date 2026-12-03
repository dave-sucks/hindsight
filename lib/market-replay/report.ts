/**
 * A market replay's report: the base rates and every pick, as markdown, and
 * the best ten marked with what our book did with each stock. Pure.
 */
import type { Pick, ReplayResult } from "./engine";

/** What the book did with a stock: held it, watched it, passed on it, or never had it. */
export type BookMark = { mark: "held" | "watched" | "passed" | "never saw"; detail?: string };

export interface BaseRates {
  picks: number;
  closed: number;
  open: number;
  /** Closed picks with a gain, % of closed. */
  winRate: number | null;
  medianSessions: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  /** Average return per closed pick. */
  expectancy: number | null;
  /** Every pick, the open ones marked at the last close. */
  allWinRate: number | null;
  allAverage: number | null;
  allMedian: number | null;
}

const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}
const share = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

export function baseRates(picks: Pick[]): BaseRates {
  const closed = picks.filter((p) => p.soldOn);
  const wins = closed.filter((p) => p.returnPct > 0);
  const losses = closed.filter((p) => p.returnPct <= 0);
  return {
    picks: picks.length,
    closed: closed.length,
    open: picks.length - closed.length,
    winRate: share(wins.length, closed.length),
    medianSessions: median(closed.map((p) => p.sessions)),
    avgWin: mean(wins.map((p) => p.returnPct)),
    avgLoss: mean(losses.map((p) => p.returnPct)),
    expectancy: mean(closed.map((p) => p.returnPct)),
    allWinRate: share(picks.filter((p) => p.returnPct > 0).length, picks.length),
    allAverage: mean(picks.map((p) => p.returnPct)),
    allMedian: median(picks.map((p) => p.returnPct)),
  };
}

/** How the picks ended, by the trigger that ended them, most first. */
export function endings(picks: Pick[]): Array<{ endedBy: string; from: string; n: number; avg: number | null }> {
  const by = new Map<string, Pick[]>();
  for (const p of picks) {
    const key = `${p.endedKind}\u0000${p.endedFrom ?? ""}`;
    by.set(key, [...(by.get(key) ?? []), p]);
  }
  return [...by.entries()]
    .map(([k, ps]) => ({ endedBy: k.split("\u0000")[0], from: k.split("\u0000")[1], n: ps.length, avg: mean(ps.map((p) => p.returnPct)) }))
    .sort((a, b) => b.n - a.n);
}

const pct = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`);
const $ = (n: number | null) => (n == null ? "—" : `$${n.toFixed(2)}`);
const FROM: Record<string, string> = { THESIS: "playbook", ANALYST: "analyst", ACCOUNT: "account", STOP_WHEN_BUYING: "Stop when buying" };
const cell = (s: string) => s.replace(/\|/g, "\\|");

export function ratesTable(r: BaseRates): string[] {
  return [
    "| Picks | Sold | Still held | Win rate (sold) | Median hold (sold) | Average win | Average loss | Average per sold pick | All picks: up | All picks: average | All picks: median |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    `| ${r.picks} | ${r.closed} | ${r.open} | ${r.winRate == null ? "—" : `${r.winRate}%`} | ${r.medianSessions == null ? "—" : `${r.medianSessions} sessions`} | ${pct(r.avgWin)} | ${pct(r.avgLoss)} | ${pct(r.expectancy)} | ${r.allWinRate == null ? "—" : `${r.allWinRate}%`} | ${pct(r.allAverage)} | ${pct(r.allMedian)} |`,
  ];
}

export function endingsTable(picks: Pick[]): string[] {
  return [
    "| Ended by | From | Picks | Average return |",
    "|---|---|---|---|",
    ...endings(picks).map((e) => `| ${cell(e.endedBy)} | ${e.from ? FROM[e.from] ?? e.from : "—"} | ${e.n} | ${pct(e.avg)} |`),
  ];
}

const marked = (m: BookMark | undefined) => (m ? `${m.mark}${m.detail ? ` (${m.detail})` : ""}` : "—");

/** One row per pick, in the order bought. */
export function picksTable(picks: Pick[], book?: Map<string, BookMark>): string[] {
  return [
    "| Stock | Bought | At | Floor | Trims / adds | Sold | At | Ended by | Sessions | Return | Our book |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...picks.map((p) => {
      const sale = p.fills.find((f) => f.action === "SELL");
      const middle = p.fills.filter((f) => f.action === "TRIM" || f.action === "ADD").map((f) => `${f.action === "TRIM" ? "trim" : "add"} ${f.day.slice(5)} ${$(f.price)}`);
      return `| ${p.ticker}${p.firstDay ? "¹" : ""} | ${p.boughtOn} | ${$(p.buyPrice)} | ${$(p.floor.price)}${p.floor.how === "the playbook's floor" ? "" : "²"} | ${middle.join("; ") || "—"} | ${p.soldOn ?? "still held"} | ${$(sale?.price ?? null)} | ${cell(p.endedBy)}${p.endedFrom && p.endedFrom !== "THESIS" ? ` (${FROM[p.endedFrom]})` : ""} | ${p.sessions} | ${pct(p.returnPct)} | ${marked(book?.get(p.ticker))} |`;
    }),
  ];
}

/** The ten best returns, one per stock (its best pick). */
export function bestTen(picks: Pick[]): Pick[] {
  const best = new Map<string, Pick>();
  for (const p of picks) if (!best.has(p.ticker) || best.get(p.ticker)!.returnPct < p.returnPct) best.set(p.ticker, p);
  return [...best.values()].sort((a, b) => b.returnPct - a.returnPct).slice(0, 10);
}

export function bestTenTable(picks: Pick[], book?: Map<string, BookMark>): string[] {
  return [
    "| Stock | Bought | At | Sold | Ended by | Return | Our book |",
    "|---|---|---|---|---|---|---|",
    ...bestTen(picks).map((p) => `| ${p.ticker} | ${p.boughtOn} | ${$(p.buyPrice)} | ${p.soldOn ?? "still held"} | ${cell(p.endedBy)} | ${pct(p.returnPct)} | ${marked(book?.get(p.ticker))} |`),
  ];
}

/** The counts behind the picks: watches written, Stop watchings, refused buys, triggers missing a key. */
export function countsLines(r: ReplayResult): string[] {
  const missing = Object.entries(r.keysMissing).sort((a, b) => b[1] - a[1]);
  return [
    `- Watches written: ${r.watchesWritten}; Stop watching fired: ${r.stoppedWatching}.`,
    `- Buys that fired with no floor the playbook's rules allow (place_trade refuses them): ${r.refused.length}${r.refused.length ? ` (${[...new Set(r.refused.map((x) => x.ticker))].slice(0, 12).join(", ")}${r.refused.length > 12 ? ", …" : ""})` : ""}.`,
    ...(missing.length ? [`- Watch triggers not written for want of a chart number: ${missing.map(([s, n]) => `"${s}" ${n}`).join("; ")}.`] : []),
  ];
}
