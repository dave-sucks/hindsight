/**
 * The cases: every stock we hold and every stock we watch, held then
 * watched, each once with its analyst, the first sentence of its belief and
 * its KPIs. The Market Reviewer reads each headline against what a case
 * hinges on (expert review 2.5-5). A holding's KPIs are sent whole; a
 * watch's without a closing sentence that says only when it is read (expert
 * review F1-32: the desk knows its positions cold and the watchlist in
 * brief, and the week's reports are their own fact, this_week). A watch says how it moved on the price's
 * session, from the live quote, as a holding does in the portfolio (gap g-reviewer-watch-moves: PANW up 10%
 * on Nov 30 and Dec 3 drew no note in 16 runs, since nothing told the reviewer it moved). One read of
 * its context,
 * "the_cases" (lib/agent/engine/parts.ts). Buy prices are the traders' business, not
 * the news desk's: the agents that trade read the stock table or their own
 * stocks (the_book).
 */
import { firstSentence, signedPct } from "@/lib/portfolio/snapshot";
import { isMarketOpen, isTradingDay, sessionOpenAt } from "@/lib/market-hours";
import type { OffHoursMove } from "@/lib/market-data/off-hours-move";
import { stripCitationTags } from "@/lib/thesis/clean-text";

export interface CaseRow {
  ticker: string;
  status: "HOLDING" | "WATCHING";
  /** The analyst that covers it. */
  analyst: string | null;
  belief: string | null;
  kpis: string[];
  /** A watch's move on its price's session (the live quote's `dp`), and that session's day ("Mon, Nov 30"). */
  move?: WatchMove | null;
  /** How it has traded since its last close while the market is shut (lib/market-data/off-hours-move.ts): held or watched. */
  offHours?: OffHoursMove | null;
}

/** A watch's move on one session: its % against the close before, and the session's day ("Mon, Nov 30"). */
export interface WatchMove {
  pct: number;
  on: string;
}

/** " · +10.2% on Mon, Nov 30": a watch's move as its row says it, right after the ticker; one that rounds to nothing is "0.0%". */
const movedOn = (m: WatchMove) => ` · ${Math.abs(m.pct) < 0.05 ? "0.0%" : signedPct(m.pct)} on ${m.on}`;

/** "1.5M", "17K", "850": shares as a row says them. */
const shareCount = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)));

/** " · −5.9% since Fri, Dec 4's close, on 1.5M shares": how a stock has traded since its close, held or watched. */
const sinceClose = (m: OffHoursMove) => ` · ${Math.abs(m.pct) < 0.05 ? "0.0%" : signedPct(m.pct)} since ${m.since}'s close, on ${shareCount(m.shares)} shares`;

/**
 * What makes a closing "Read …" sentence more than its timing, so it is kept: a second clause or an aside
 * (a semicolon, brackets), a reason or an expectation (since, judged, so, expected), or a date (a month, a
 * year, a fiscal year, a day written 12/9). "Read at each quarterly report." has none of them.
 */
const MONTH = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/;
const saysMore = (sentence: string) =>
  /[;()[\]]/.test(sentence) || /\b(?:since|judged|so|expected)\b/i.test(sentence) || MONTH.test(sentence) || /\b(?:19|20)\d\d\b|\bFY ?\d{2,4}\b|\b\d{1,2}\/\d{1,2}\b/.test(sentence);

/**
 * A KPI without its closing sentence on when it is read ("… wrong under 45%. Read at each quarterly report."
 * ends at "45%."). Only a last sentence that opens with "Read" and says nothing but the timing is taken
 * off, whole. One that carries a reading, a reason or a date (`saysMore`) stays, and so does a KPI that
 * says when it is read any other way.
 */
export function withoutWhenRead(kpi: string): string {
  const starts = [...kpi.matchAll(/(?<=[.!?)]\s)Read\s/g)];
  const at = starts.length ? starts[starts.length - 1].index : -1;
  if (at <= 0) return kpi;
  const last = kpi.slice(at).trim();
  return firstSentence(last) === last && !saysMore(last) ? kpi.slice(0, at).trimEnd() : kpi;
}

/** Each stock once, the held one when two analysts cover it, held then watched, each by ticker. */
export function casesText(rows: CaseRow[]): string {
  const one = new Map<string, CaseRow>();
  for (const r of rows) {
    const k = r.ticker.toUpperCase();
    if (!one.has(k) || (r.status === "HOLDING" && one.get(k)!.status !== "HOLDING")) one.set(k, r);
  }
  const all = [...one.values()].sort((a, b) => a.ticker.localeCompare(b.ticker));
  const clean = (xs: string[]) => xs.map((x) => stripCitationTags(x).trim()).filter(Boolean);
  // A holding's move is in the portfolio; a watch's is here, or nowhere.
  const moved = (r: CaseRow) => (r.status === "WATCHING" && r.move ? movedOn(r.move) : "") + (r.offHours ? sinceClose(r.offHours) : "");
  const stock = (r: CaseRow) => [
    `- ${r.ticker.toUpperCase()}${moved(r)}${r.analyst ? ` · ${r.analyst}` : ""} · ${firstSentence(stripCitationTags(r.belief ?? "")) ?? "no belief written"}`,
    ...clean(r.kpis).map((x) => `  - ${r.status === "WATCHING" ? withoutWhenRead(x) : x}`),
  ];
  const list = (title: string, rs: CaseRow[]) => [`${title} (${rs.length}):`, ...(rs.length ? rs.flatMap(stock) : ["- none"])].join("\n");
  return ["## The book, and what each case rests on", list("Holding", all.filter((r) => r.status === "HOLDING")), list("Watching", all.filter((r) => r.status === "WATCHING"))].join("\n");
}

/**
 * A cases text written before the watches were cut, as it is sent today: each KPI line of a stock listed
 * under "Watching (n):" is cut as `withoutWhenRead` cuts it; the holdings and every other line stand. For
 * the replay of a saved day (scripts/hero-case.ts), whose text was sent whole. A day before expert review
 * 2.5-5 listed the stocks first and every stock's KPIs after, under the ticker alone: the first list says
 * which are watched. A watch's row takes its move (`moves`, by ticker: the case's, as of its moment) when it
 * has none, and every row its move since the close (`offHours`) when the day was sent without it.
 */
export function casesAsSentToday(text: string, moves: Readonly<Record<string, WatchMove>> = {}, offHours: Readonly<Record<string, OffHoursMove>> = {}): string {
  const held = new Set<string>();
  const watched = new Set<string>();
  let list: "Holding" | "Watching" | null = null;
  let stock: string | null = null;
  return text
    .split("\n")
    .map((line) => {
      const head = /^(Holding|Watching) \(\d+\):$/.exec(line);
      if (head) list = head[1] as "Holding" | "Watching";
      else if (line.startsWith("## ")) list = null;
      const named = /^- ([A-Z][A-Z.]{0,6})(?: · |$)/.exec(line);
      if (named) {
        stock = named[1];
        if (list) (list === "Holding" ? held : watched).add(stock);
        const move = list === "Watching" && !/^- [A-Z.]+ · (?:[+−]\d+\.\d|0\.0)% on /.test(line) ? moves[stock] : undefined;
        const withMove = move ? line.replace(/^- [A-Z.]+/, (t) => `${t}${movedOn(move)}`) : line;
        const since = /'s close, on [\d.]+[MK]? shares/.test(withMove) ? undefined : offHours[stock];
        return since ? withMove.replace(/^- [A-Z.]+(?: · (?:[+−]\d+\.\d|0\.0)% on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2})?/, (t) => `${t}${sinceClose(since)}`) : withMove;
      }
      return line.startsWith("  - ") && stock != null && watched.has(stock) && !held.has(stock) ? withoutWhenRead(line) : line;
    })
    .join("\n");
}

/** The tickers a cases text lists under "Watching (n):". */
export function watchedIn(text: string): string[] {
  const out: string[] = [];
  let watching = false;
  for (const line of text.split("\n")) {
    const head = /^(Holding|Watching) \(\d+\):$/.exec(line);
    if (head) watching = head[1] === "Watching";
    else if (line.startsWith("## ")) watching = false;
    const named = watching ? /^- ([A-Z][A-Z.]{0,6})(?: · |$)/.exec(line) : null;
    if (named) out.push(named[1]);
  }
  return out;
}

/** The cases of one account's book (paper or live). Null when it can't be read. */
export async function loadCases(args: { accountId: string; environment: "PAPER" | "LIVE" }): Promise<string | null> {
  // Imported here so the text can be written in the browser and in tests with no database.
  const { prisma } = await import("@/lib/prisma");
  const theses = await prisma.thesis
    .findMany({
      where: { status: { in: ["HOLDING", "WATCHING"] }, researchRun: { agentConfig: { accountId: args.accountId, tradingEnvironment: args.environment } } },
      select: { ticker: true, status: true, coreBelief: true, kpis: true, researchRun: { select: { agentConfig: { select: { name: true } } } } },
      orderBy: [{ ticker: "asc" }, { id: "asc" }],
    })
    .catch(() => null);
  if (!theses) return null;
  const { moves, offHours } = await bookMoves(args, theses.map((t) => t.ticker), theses.filter((t) => t.status === "WATCHING").map((t) => t.ticker.toUpperCase()));
  return casesText(
    theses.map((t) => ({
      ticker: t.ticker,
      status: t.status === "HOLDING" ? "HOLDING" : "WATCHING",
      analyst: t.researchRun?.agentConfig?.name ?? null,
      belief: t.coreBelief,
      kpis: t.kpis ?? [],
      move: moves.get(t.ticker.toUpperCase()) ?? null,
      offHours: offHours.get(t.ticker.toUpperCase()) ?? null,
    })),
  );
}

/** "Mon, Nov 30": the Eastern day of a moment (a quote's print, a bar's session). */
export const sessionDay = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });

/** The Eastern day of the last session that has opened by `now` (YYYY-MM-DD): today once its bell has rung, else the trading day before. */
export function lastSessionDay(now: Date): string {
  const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const today = ymd(now);
  if (isTradingDay(now) && now >= sessionOpenAt(today)) return today;
  let cursor = new Date(new Date(`${today}T16:00:00Z`).getTime() - 86_400_000);
  while (!isTradingDay(cursor)) cursor = new Date(cursor.getTime() - 86_400_000);
  return ymd(cursor);
}

/**
 * Each watch's move on its price's session, from the one place the live price comes from (live-quote.ts), as the
 * portfolio's holdings read it: the tape in the session, the last close outside it, against the close before. A
 * watch with no quote, none with a prior close, or a price from before the last session (a stock that hasn't traded
 * since) has no move; the list is sent without it. Alpaca only (no Finnhub fallback, as the heatmap): the reviewer's
 * loaders and the trigger check's fallback share Finnhub's 60 calls a minute, and a watch it can't price says nothing.
 *
 * While the market is shut the price is that close, so every stock, held or watched, also says how it has traded
 * since (lib/market-data/off-hours-move.ts: gap g-reviewer-premarket, MU down 5.9% before the open on Dec 7 with a
 * silent row). In the session the live price is the move, and there is no close to measure from.
 */
async function bookMoves(
  args: { accountId: string; environment: "PAPER" | "LIVE" },
  tickers: string[],
  watched: string[],
  now = new Date(),
): Promise<{ moves: Map<string, WatchMove>; offHours: Map<string, OffHoursMove> }> {
  const moves = new Map<string, WatchMove>();
  let offHours = new Map<string, OffHoursMove>();
  if (tickers.length === 0) return { moves, offHours };
  try {
    const [{ getOwnerUserId }, { resolveAlpacaCredentials }, { getLiveQuotes, splitsFor, splitFactor }, { getOffHoursMoves }] = await Promise.all([
      import("@/lib/auth/account"),
      import("@/lib/actions/api-keys.actions"),
      import("@/lib/market-data/live-quote"),
      import("@/lib/market-data/off-hours-move"),
    ]);
    const userId = await getOwnerUserId(args.accountId);
    const creds = userId ? ((await resolveAlpacaCredentials(userId, args.environment).catch(() => null)) ?? undefined) : undefined;
    const quotes = await getLiveQuotes([...new Set(tickers.map((t) => t.toUpperCase()))], { caller: "other", creds, fallback: false });
    const since = lastSessionDay(now);
    const dayOf = (unixSeconds: number) => new Date(unixSeconds * 1000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    for (const [ticker, r] of Object.entries(quotes)) {
      const q = r.quote;
      if (watched.includes(ticker.toUpperCase()) && q && typeof q.dp === "number" && Number.isFinite(q.dp) && q.t > 0 && dayOf(q.t) >= since) moves.set(ticker.toUpperCase(), { pct: q.dp, on: sessionDay(q.t) });
    }
    if (!isMarketOpen(now)) {
      // Only a close from the last session: a stock that hasn't traded since (a halt) has no move, and can't stretch the
      // book's one bars request back weeks. A split since the close puts the close in today's shares, as the quote's own
      // prior close is (live-quote.ts), so a 10-for-1 doesn't read as −90%.
      const splits = await splitsFor(now, { caller: "other", creds });
      const today = now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
      const closes = new Map(
        Object.entries(quotes).flatMap(([ticker, r]) => {
          const q = r.quote;
          if (!q || !(q.c > 0) || !(q.t > 0) || dayOf(q.t) < since) return [];
          const at = new Date(q.t * 1000);
          return [[ticker.toUpperCase(), { close: q.c * splitFactor(splits[ticker.toUpperCase()] ?? [], dayOf(q.t), today), at }] as const];
        }),
      );
      offHours = await getOffHoursMoves(closes, now);
    }
  } catch (err) {
    console.warn(`[book] the stocks' moves couldn't be read: ${err instanceof Error ? err.message : err}`);
  }
  return { moves, offHours };
}
