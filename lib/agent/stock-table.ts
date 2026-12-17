/**
 * The stock table: one row a stock, the same for every reader. Every row
 * carries the market columns (`MARKET_COLUMNS`), one writer for any stock,
 * ours or not. A table of our stocks (get_theses, the `the_book` fact) is one
 * row per thesis, the same columns whatever its status (`THESIS_COLUMNS`):
 * Status is a column, and the Position, Since and Triggers cells carry what
 * the thesis has, holdings first. A table of stocks (get_stocks) names our
 * status on each row. The run page draws the same rows in its one table
 * (`tableOf`; components/domain/stock-table.tsx for our stocks, a `table`
 * item for get_stocks). An agent reads our stocks' table without the columns
 * no decision quoted (`PAGE_ONLY`), with each trigger's id and each trade
 * waiting as get_trades says it (`groupsOf(table, "agent")`); the run page
 * keeps its columns. Pure: no database, safe in the browser.
 */
import { minutesIntoSession, sessionProgress } from "@/lib/market-hours";
import { playbookName } from "@/lib/agent/knowledge/setups";
import { etDateOf } from "@/lib/market-data/intraday-window";
import type { SituationCode } from "@/lib/agent/situations";

export interface StockTableRow {
  /** The thesis, so the screen can open the stock; not a column. */
  id?: string;
  /** On a get_theses read at row or full, the stock's thesis and its facts at that depth (lib/agent/row-for-model.ts); not a column. */
  thesis?: Record<string, unknown>;
  /** On a get_theses read at row or full, the stock's chart line and its data at that depth as get_stocks writes them; not a column. */
  stockData?: string | null;
  ticker: string;
  /** Our status on it (`STATUS_WORD`, lib/agent/stock-table-load.ts): held, watch, promoted (just moved from paper to live), passed or retired; on a table of stocks, empty when we have none. */
  status: string;
  /** The stock's analyst; null on one analyst's own read. */
  analyst: string | null;
  /** The situations the stock is in, lead first, each as its tag: the decision on the table, then why (`situationTags`). */
  situations: string[];
  /** The same situations by their codes; not a column: the Agent work tab counts them (lib/performance/agent-work.ts). */
  situationCodes?: SituationCode[];
  /** The playbook it was written on; null when none is named. */
  playbook: string | null;
  /** The stock's GICS industry (expert review 1.14-4); null until it is classified, which the cell says. */
  industry?: string | null;
  price: number | null;
  /** The price against the close of the session before it, in %. */
  dayPct: number | null;
  /** While the market is shut, how it has traded since that close (lib/market-data/off-hours-move.ts): its move in %, and the shares since. Absent in the session. */
  sinceClosePct?: number | null;
  sinceCloseShares?: number | null;
  /** Volume so far ÷ the normal volume by this time of day (the note says how far in); after the close, the day's ÷ its 20-session average. */
  volume: number | null;
  move5dPct: number | null;
  /** The stock's month and three months against the S&P's, in points. */
  vsSpy1M: number | null;
  vsSpy3M: number | null;
  /** The price against its 21-day average (the last 21 closes), in %: a leader that runs shows on it long before the 50-day. The screen's vs_sma21. */
  vs21dPct?: number | null;
  /** The price against its 50-day average, in %. */
  vs50dPct: number | null;
  /** The price against its 52-week high, in %. */
  offHighPct: number | null;
  /** The company's market value, in dollars, from the day's listing. */
  marketCap?: number | null;
  /** On a table of stocks, the numbers of the columns it was filtered or sorted on beyond the market columns, in `StockTable.extraColumns` order, as cells. */
  extra?: string[];
  /** A holding's shares ("20", a short's "20 short"), what we paid a share, and the gain from it in percent (`openPositionCells`, lib/agent/position-line.ts). */
  shares?: string | null;
  cost?: number | null;
  gainPct?: number | null;
  /**
   * The rest of a holding's position in its writer's words (`openPositionCells`): what it is worth, the gain and the
   * day's move in dollars, its share of the account, the high since we bought. On a stock we don't hold, its last sale
   * and what it made. Empty when there is neither.
   */
  position?: string | null;
  /** The move since the status began, against the S&P over the same days (`sinceCell`); null when its start isn't known. */
  since?: SinceFacts | null;
  /** The stock's own triggers, each its sentence with where its line is and how far the price is from it (lib/agent/triggers/distance.ts). */
  triggers?: string[];
  /** Each of those triggers' ids, in the same order, short as the stock's row says them (lib/agent/triggers/short-id.ts). */
  triggerIds?: string[];
  /** A thesis passed on or retired: the first sentence of its closing note, as stored. */
  why?: string | null;
  /** The analyst's outlook: bullish, neutral or bearish; "not rated" on a stock with a view and no outlook yet. */
  outlook: string | null;
  conviction: string | null;
  /** The next earnings report, YYYY-MM-DD, when the calendar has it, and the days to it. */
  nextReport: string | null;
  reportDays: number | null;
  /** The stock's calendar couldn't be read: its next report is unknown, not unscheduled. */
  reportNotRead?: true;
  /** A trade on it that waits for the owner: "sell 300". */
  waiting: string | null;
  /** Each trade on it that waits for the owner, as get_trades' line says it (`proposalLine`): what an agent reads. */
  waitingLines?: string[];
}

/** Where a thesis's status began: a holding's first buy, a watch's first saved price. */
export interface SinceFacts {
  /** Where the status began: the first buy, the watch, or the day a thesis was passed on or retired (sold, dropped, replaced). */
  from: "bought" | "watch" | "passed" | "sold" | "dropped" | "replaced";
  /** When (ISO). */
  on: string;
  /** The price then: the first buy's fill, the watch's first saved price, the last close the day a thesis ended. */
  price: number;
  /** The price now against it, in %. */
  pct: number | null;
  /** Days since. */
  days: number;
  /** The S&P (SPY) over the same days, in %. */
  spPct: number | null;
}

export interface StockTable {
  /** When the newest price printed (ISO): the session Day and Volume are of. */
  asOf: string | null;
  rows: StockTableRow[];
  /** "stocks": any stocks, our status on each (get_stocks). Absent: our stocks, one row per thesis, holdings first. */
  of?: "stocks";
  /** On a table of stocks: the close the evening screen table is of (YYYY-MM-DD): the extra columns' numbers are that close's. */
  closeOf?: string | null;
  /** On a table of stocks: the columns it was filtered or sorted on beyond the market columns, by their filter names. */
  extraColumns?: Array<{ key: string; label: string }>;
  /** On a table of stocks: the market columns a line shows only when screened on (`SCREENED_ONLY`) that it was filtered or sorted on. */
  screenedOn?: string[];
}

export type StockColumnKind = "text" | "money" | "pct" | "times";

export interface StockColumn {
  key: keyof StockTableRow;
  label: string;
  kind: StockColumnKind;
  /** The column's name on the run page when it differs from the agent's: a screen column the agent knows by its filter key. */
  heading?: string;
  /** A cell that reads more than its own number ("+24.6% · 65d"); null is a dash. */
  cell?: (row: StockTableRow) => string | null;
}

const NONE = "—";
const signedPct = (v: number) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(1)}%`;
const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

const STOCK: StockColumn = { key: "ticker", label: "Stock", kind: "text" };
const ANALYST: StockColumn = { key: "analyst", label: "Analyst", kind: "text" };
const SITUATION: StockColumn = { key: "situations", label: "Situation", kind: "text" };
/** The playbook by its name, as the stock's own row says it; "none" for a stock with no playbook. */
const PLAYBOOK: StockColumn = { key: "playbook", label: "Playbook", kind: "text", cell: (r) => playbookName(r.playbook) };
const INDUSTRY: StockColumn = { key: "industry", label: "Industry", kind: "text", cell: (r) => r.industry ?? "not classified" };
const PRICE: StockColumn = { key: "price", label: "Price", kind: "money" };
const DAY: StockColumn = { key: "dayPct", label: "Day", kind: "pct" };
/** "1.5M", "17K", "850": shares as a cell says them. */
const shareCount = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));
/** "-5.9% · 1.5M shares": the move since the close and the shares traded since; a move that rounds to nothing is "0.0%". */
const SINCE_CLOSE: StockColumn = {
  key: "sinceClosePct",
  label: "Since close",
  kind: "pct",
  cell: (r) => (r.sinceClosePct == null ? null : `${Math.abs(r.sinceClosePct) < 0.05 ? "0.0%" : signedPct(r.sinceClosePct)}${r.sinceCloseShares != null ? ` · ${shareCount(r.sinceCloseShares)} shares` : ""}`),
};
const VOLUME: StockColumn = { key: "volume", label: "Volume", kind: "times" };
const VS_SPY_1M: StockColumn = { key: "vsSpy1M", label: "vs S&P, 1-month", kind: "pct" };
const VS_SPY_3M: StockColumn = { key: "vsSpy3M", label: "vs S&P, 3-month", kind: "pct" };
const VS_21D: StockColumn = { key: "vs21dPct", label: "vs 21-day", kind: "pct" };
const VS_50D: StockColumn = { key: "vs50dPct", label: "vs 50-day", kind: "pct" };
const MOVE_5D: StockColumn = { key: "move5dPct", label: "5-day", kind: "pct" };
const OFF_HIGH: StockColumn = { key: "offHighPct", label: "Off 52w high", kind: "pct" };
/** "$12.3B", "$850M": a company's size as a cell says it. */
const capCell = (v: number) => (v >= 1e12 ? `$${(v / 1e12).toFixed(1)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${Math.round(v / 1e6)}M`);
const MKT_CAP: StockColumn = { key: "marketCap", label: "Mkt cap", kind: "money", cell: (r) => (r.marketCap != null && r.marketCap > 0 ? capCell(r.marketCap) : null) };
const OUTLOOK: StockColumn = { key: "outlook", label: "Outlook", kind: "text" };
const CONVICTION: StockColumn = { key: "conviction", label: "Conviction", kind: "text" };
const NEXT_REPORT: StockColumn = {
  key: "nextReport",
  label: "Next report",
  kind: "text",
  cell: (r) => (r.nextReport ? `${shortDay(r.nextReport)}${r.reportDays != null ? ` · ${r.reportDays}d` : ""}` : r.reportNotRead ? "not available" : null),
};
const WAITING: StockColumn = { key: "waiting", label: "Waiting for you", kind: "text" };
const STATUS: StockColumn = { key: "status", label: "Status", kind: "text" };
const SHARES: StockColumn = { key: "shares", label: "Shares", kind: "times", cell: (r) => r.shares ?? null };
const COST: StockColumn = { key: "cost", label: "Cost", kind: "money" };
const GAIN: StockColumn = { key: "gainPct", label: "Gain", kind: "pct" };
const POSITION: StockColumn = { key: "position", label: "Position", kind: "text" };
const money2 = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "+15.9% since first bought Oct 24 at $640.00, 48d (S&P +2.1%)", "+6.2% since the watch began Nov 12 at $190.00, 29d (S&P +1.4%)". */
export function sinceCell(s: SinceFacts | null | undefined): string | null {
  if (!s) return null;
  const from = `${s.from === "bought" ? "since first bought" : s.from === "watch" ? "since the watch began" : `since ${s.from}`} ${shortDay(etDateOf(s.on))} at ${money2(s.price)}, ${s.days}d`;
  return `${s.pct != null ? `${signedPct(s.pct)} ` : ""}${from} (S&P ${s.spPct != null ? signedPct(s.spPct) : "not priced"})`;
}
// Where the status began, one fact a column: the day, the move since that day's price, the S&P over the same days.
const SINCE: StockColumn = { key: "since", label: "Since", kind: "text", cell: (r) => (r.since ? shortDay(etDateOf(r.since.on)) : null) };
const MOVE_SINCE: StockColumn = { key: "since", label: "Move since", kind: "pct", cell: (r) => (r.since?.pct != null ? signedPct(r.since.pct) : null) };
const SP_SINCE: StockColumn = { key: "since", label: "S&P same days", kind: "pct", cell: (r) => (r.since?.spPct != null ? signedPct(r.since.spPct) : null) };
// Each trigger a sentence: "; " is taken inside a trigger's parentheses, " | " and " · " by the columns.
const TRIGGERS: StockColumn = { key: "triggers", label: "Triggers", kind: "text", cell: (r) => (r.triggers?.length ? r.triggers.join(". ") : null) };
/** What an agent reads: each trigger with its id, which edit_triggers takes. */
const TRIGGERS_WITH_IDS: StockColumn = {
  ...TRIGGERS,
  cell: (r) => (r.triggers?.length ? r.triggers.map((t, i) => (r.triggerIds?.[i] ? `${t} [id ${r.triggerIds[i]}]` : t)).join(". ") : null),
};
/** What an agent reads: each trade waiting as get_trades' line says it; a read saved before the lines were kept, its trade's words. */
const WAITING_LINES: StockColumn = { key: "waiting", label: "Waiting for you", kind: "text", cell: (r) => (r.waitingLines?.length ? r.waitingLines.join("; ") : r.waiting) };
const WHY_ENDED: StockColumn = { key: "why", label: "Why it ended", kind: "text" };

/**
 * The market columns, one writer for every stock, ours or not, in this order:
 * where it trades, how it moved, against what, how big it is, when it reports.
 */
export const MARKET_COLUMNS: readonly StockColumn[] = [
  INDUSTRY, PRICE, DAY, SINCE_CLOSE, VOLUME, MOVE_5D, VS_SPY_1M, VS_SPY_3M, VS_21D, VS_50D, OFF_HIGH, MKT_CAP, NEXT_REPORT,
];

/**
 * A thesis's columns, the same whatever its status, in a set order so what matters most comes first: the stock, its
 * status, the price and the day; where its status began and the move since against the S&P; the position's shares,
 * cost and gain; its own triggers, its situations and the trade waiting for you. Then the rest of the market columns,
 * the rest of the position, who and what it belongs to, and the analyst's view.
 */
export const THESIS_COLUMNS: readonly StockColumn[] = [
  STOCK, STATUS, PRICE, DAY, SINCE, MOVE_SINCE, SP_SINCE, SHARES, COST, GAIN, TRIGGERS, SITUATION, WAITING,
  ...MARKET_COLUMNS.filter((c) => c !== PRICE && c !== DAY && c !== INDUSTRY), POSITION, ANALYST, PLAYBOOK, INDUSTRY, OUTLOOK, CONVICTION,
];

/**
 * The thesis columns no decision quoted: what we paid is get_positions', the rest get_stocks'. An agent's
 * table leaves them out; the run page keeps them.
 */
const PAGE_ONLY: readonly StockColumn[] = [COST, MOVE_5D, VS_SPY_3M, MKT_CAP, INDUSTRY];

/** A thesis's columns as an agent reads them: the page's, less `PAGE_ONLY`, each trigger with its id, each trade waiting as get_trades' line, and why a thesis that ended ended. */
const AGENT_THESIS_COLUMNS: readonly StockColumn[] = THESIS_COLUMNS.filter((c) => !PAGE_ONLY.includes(c)).flatMap((c) =>
  c === TRIGGERS ? [TRIGGERS_WITH_IDS] : c === WAITING ? [WAITING_LINES] : c === STATUS ? [STATUS, WHY_ENDED] : [c],
);

/**
 * A thesis's own columns in a block at row or full, after the stock as get_stocks gives it (which says the market
 * columns and our status): where its status began, the position, its situations, who and what it belongs to, the
 * analyst's view, and why one that ended ended. Its triggers and a trade waiting are the row's own fields.
 */
const RECORD_COLUMNS: readonly StockColumn[] = AGENT_THESIS_COLUMNS.filter(
  (c) => c !== STOCK && c !== STATUS && c !== TRIGGERS_WITH_IDS && c !== WAITING_LINES && !MARKET_COLUMNS.includes(c),
);

/** Our status on a stock (the thesis's), on a table of stocks; blank when we have none. */
const OURS: StockColumn = { key: "status", label: "Ours", kind: "text" };

/** The market columns a line of any stock shows only when the screen filtered or sorted on them: no decision quoted them. */
const SCREENED_ONLY: readonly StockColumn[] = [INDUSTRY, MOVE_5D, VS_SPY_3M, MKT_CAP];
/** Every one of them: a stock's own row (stock-part.ts) is a stock read alone, not a scan's line. */
export const ALL_SCREENED_ONLY = SCREENED_ONLY.map((c) => c.key);

/** Any stock's columns (get_stocks): the stock, our status, the market columns, then any column it was filtered or sorted on. */
export function stockColumns(table: StockTable): StockColumn[] {
  return [
    STOCK, OURS, ...MARKET_COLUMNS.filter((c) => !SCREENED_ONLY.includes(c) || table.screenedOn?.includes(c.key)),
    // The agent reads the filter key it can screen on again; the page, the column's name. A company figure's quarter is a date, the rest numbers.
    ...(table.extraColumns ?? []).map((c, i): StockColumn => ({ key: "extra", label: c.key, heading: c.label, kind: c.key === "quarter" ? "text" : "times", cell: (r) => r.extra?.[i] ?? null })),
  ];
}

export interface StockGroup {
  label: "Theses" | "Stocks";
  columns: StockColumn[];
  rows: StockTableRow[];
}

/** Since close is there only while the market is shut: some row has a move since the close. */
const afterTheClose = (table: StockTable) => table.rows.some((r) => r.sinceClosePct != null);

/**
 * The table's one group: our stocks, one row per thesis whatever its status; or any stocks. Analyst only when a row
 * names one; Since close only while the market is shut; why it ended only when one did. Our stocks as the run page
 * draws them, or as an agent reads them (`AGENT_THESIS_COLUMNS`). Empty with no row.
 */
export function groupsOf(table: StockTable, reader: "page" | "agent" = "page"): StockGroup[] {
  const named = table.rows.some((r) => r.analyst);
  const shut = afterTheClose(table);
  const ended = table.rows.some((r) => r.why);
  const cols = (c: readonly StockColumn[]) => c.filter((x) => (x.key !== "analyst" || named) && (x.key !== "sinceClosePct" || shut) && (x.key !== "why" || ended));
  if (!table.rows.length) return [];
  return table.of === "stocks"
    ? [{ label: "Stocks", columns: cols(stockColumns(table)), rows: table.rows }]
    : [{ label: "Theses", columns: cols(reader === "agent" ? AGENT_THESIS_COLUMNS : THESIS_COLUMNS), rows: table.rows }];
}

/** One cell as text: the same words for the agent and the screen. */
export function stockCell(row: StockTableRow, col: StockColumn): string {
  if (col.cell) return col.cell(row) ?? NONE;
  const v = row[col.key];
  if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return NONE;
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "string") return col.key === "conviction" || col.key === "outlook" ? v.toLowerCase() : v;
  if (typeof v !== "number") return String(v);
  switch (col.kind) {
    case "money":
      return money2(v);
    case "pct":
      return signedPct(v);
    case "times":
      return `${v.toFixed(1)}x`;
    default:
      return String(v);
  }
}

/** The columns that name things (who, where, which playbook): the run page draws them after the numbers. */
const NAMES: ReadonlySet<keyof StockTableRow> = new Set(["analyst", "industry", "playbook"]);

/**
 * One group as the run page's one table draws it (components/ai-elements/tool-progress.tsx):
 * the same columns, labels and cells as the agent's rows, the stock in the
 * first column, and the numbers before the names so they show without
 * scrolling. Numbers right-aligned; a move coloured by its sign.
 */
export function tableOf(group: StockGroup): { columns: string[]; align: number[]; rows: { ticker: string; cells: Array<string | { text: string; tone?: "pos" | "neg" }> }[] } {
  const rest = group.columns.filter((c) => c.key !== "ticker");
  const cols = [...rest.filter((c) => !NAMES.has(c.key)), ...rest.filter((c) => NAMES.has(c.key))];
  return {
    columns: cols.map((c) => c.heading ?? c.label),
    align: cols.flatMap((c, i) => (c.kind === "text" ? [] : [i])),
    rows: group.rows.map((row) => ({
      ticker: row.ticker,
      cells: cols.map((c) => {
        const text = stockCell(row, c);
        const v = row[c.key];
        if (c.kind !== "pct" || typeof v !== "number" || v === 0) return text;
        return { text, tone: v > 0 ? ("pos" as const) : ("neg" as const) };
      }),
    })),
  };
}

/** A thesis passed on or retired: its Status cell opens with the word (`statusCell`, stock-table-load.ts). */
export const endedRow = (r: Pick<StockTableRow, "status">): boolean => /^(passed|retired|sold|dropped|replaced)\b/.test(r.status);
/** Held first, then the live watches, then the theses that ended. */
const rank = (r: StockTableRow) => (r.status === "held" ? 0 : endedRow(r) ? 2 : 1);

/** The orders get_theses can sort a list by: a move the table already carries, the day's or the one since the status began (Since). */
export const STOCK_SORTS = ["day", "since"] as const;
const SORT_OF: Record<(typeof STOCK_SORTS)[number], (r: StockTableRow) => number | null | undefined> = { day: (r) => r.dayPct, since: (r) => r.since?.pct };

/** Holdings first, then the watches, then the theses that ended, each by the move asked for; a stock without it last, then by ticker. */
export function sortStockRowsBy(rows: StockTableRow[], by: (typeof STOCK_SORTS)[number], order: "asc" | "desc"): StockTableRow[] {
  const of = (r: StockTableRow) => {
    const v = SORT_OF[by](r);
    return typeof v === "number" ? (order === "asc" ? v : -v) : Infinity;
  };
  return [...rows].sort((a, b) => rank(a) - rank(b) || of(a) - of(b) || a.ticker.localeCompare(b.ticker));
}

const ET = { timeZone: "America/New_York" } as const;

/** "Thu, Nov 19, 4:00 PM ET". */
export function sessionStamp(asOf: string | null): string | null {
  if (!asOf) return null;
  const d = new Date(asOf);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.toLocaleDateString("en-US", { ...ET, weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { ...ET, hour: "numeric", minute: "2-digit" })} ET`;
}

/**
 * What the columns are, said once above the rows. While the session the prices are of is still open,
 * Volume is a count so far against the normal by that time of day (`volumeRatio`), and the note says
 * how far in.
 */
/** When a table's prices are of, the same on every table of stocks: the market columns are all at that price (`marketCells`). */
function pricesSentence(table: StockTable): string {
  const at = sessionStamp(table.asOf);
  const progress = table.asOf && at ? sessionProgress(new Date(table.asOf)) : null;
  const soFar = progress && progress.minutes < progress.total ? progress : null;
  return `${
    soFar
      ? `Prices as of ${at}, ${minutesIntoSession(soFar)}; Day and Volume are so far today, Volume against the normal volume by this time of day.`
      : `Prices${at ? ` as of ${at}` : table.closeOf ? ` as of the ${shortDay(table.closeOf)} close` : ""}; Day and Volume are that session's, Volume against its 20-day normal.`
  }${afterTheClose(table) ? " Since close: how the stock has traded since that close (after hours, overnight, before the open), on how many shares; nothing trades on it." : ""}`;
}

/** What the columns mean, once: above a table of lines, or above one block a stock (a read at row or full). */
export function stockTableNote(table: StockTable, blocks = false): string {
  if (table.of === "stocks") return stocksNote(table);
  // Two sentences' worth (expert review F1-26): what a column's name already says is not said again.
  return [
    `${blocks ? "Each thesis a block, the same fields whatever its status: the stock as get_stocks gives it at the same depth, then our thesis on it" : "Each thesis a line, the same columns whatever its status"}: the ones we hold first, then the ones we watch (promoted: just moved from paper to live), then any passed on or retired, each sorted by the day's move, biggest rise first. ${pricesSentence(table)}`,
    `Situation: why the stock is in front of its analyst now; ${NONE} is a quiet stock. Shares, Gain: the shares we hold and the gain from what we paid. Position: what it is worth, the gain and the day's move in dollars, its share of the account and the high since we bought; on a stock we don't hold, its last sale and what it made. Since: the day we first bought it, the watch began or it ended; Move since: the price's move from that day's price; S&P same days: the S&P over those days.${blocks ? "" : ` Triggers: the stock's own, each with where its line is today, how far the price has to move to reach it, and its id; "met now": the whole trigger is true at today's price; "reached": the price is there, and the rest isn't true or couldn't be read. Waiting for you: each trade that waits for the owner, as get_trades gives it.`}`,
  ].join(" ");
}

/** A table of stocks' note: when its prices are of, as every table of stocks says it; the columns it was screened on beyond the market columns are the evening table's, as of its close. */
function stocksNote(table: StockTable): string {
  const extra = table.extraColumns?.length && table.closeOf && table.asOf ? ` ${table.extraColumns.map((c) => c.label).join(", ")}: as of the ${shortDay(table.closeOf)} close.` : "";
  return `${pricesSentence(table)}${extra}`;
}

/**
 * Each stock as one line: the stock, then each cell after its column's name (its status among them), the empty ones
 * left out. The table's row in the words of its cells, the way the run page draws a table of one row; what a tool's
 * reply gives the stock it acted on (lib/agent/reply-lines.ts).
 */
export function stockLines(table: StockTable): string[] {
  return groupsOf(table, "agent").flatMap((g) =>
    g.rows.map((r) => {
      const cells = g.columns.filter((c) => c.key !== "ticker").map((c) => [c.label, stockCell(r, c)] as const).filter(([, v]) => v !== NONE);
      return [r.ticker, ...cells.map(([k, v]) => `${k} ${v}`)].join(" · ");
    }),
  );
}

/** The theses a get_theses read carries in its one list, beside their table lines (at row or full), in the table's order. */
export function thesesIn(data: unknown): Array<Record<string, unknown>> {
  const rows = (data as { stocks?: { rows?: StockTableRow[] } } | null | undefined)?.stocks?.rows;
  return Array.isArray(rows) ? rows.flatMap((r) => (r.thesis ? [r.thesis] : [])) : [];
}

/**
 * Each of our stocks as a block, the way a read at row or full is written: its ticker as a heading; the stock as
 * get_stocks gives it at the read's depth (its line in the market columns with our status, by get_stocks' columns;
 * then `stockData`, its chart line and its data, when the read kept them); then our thesis on it: each of its own cells
 * under its column's name (`RECORD_COLUMNS`), one a line, a cell with nothing in it left out, and `more`, the lines of
 * its thesis.
 */
export function stockBlocks(table: StockTable, more: (row: StockTableRow) => string[] = () => []): string[] {
  const named = table.rows.some((r) => r.analyst);
  const ended = table.rows.some((r) => r.why);
  const record = RECORD_COLUMNS.filter((c) => (c.key !== "analyst" || named) && (c.key !== "why" || ended));
  return table.rows.map((r) => {
    const stock = stockLines({ of: "stocks", asOf: table.asOf, closeOf: null, rows: [r] })[0];
    const cells = record.map((c) => [c.label, stockCell(r, c)] as const).filter(([, v]) => v !== NONE && v !== "");
    return [
      `### ${r.ticker}\n${stock}`,
      r.stockData ?? null,
      [`## Our thesis on $${r.ticker}`, ...cells.map(([k, v]) => `${k}: ${v}`), ...more(r)].join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n");
  });
}

/** The table as the agent reads it: the note, then each group's name and count, its column names and a line a stock. */
export function stockTableLines(table: StockTable): string[] {
  return [
    stockTableNote(table),
    ...groupsOf(table, "agent").flatMap((g) => [`${g.label} (${g.rows.length})`, g.columns.map((c) => c.label).join(" | "), ...g.rows.map((r) => g.columns.map((c) => stockCell(r, c)).join(" | "))]),
  ];
}
