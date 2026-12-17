/**
 * account-cases.ts — the yardstick's cases for the agents of the whole
 * account, the Portfolio Manager, the Market Reviewer and the look back
 * (scripts/hero-case.ts replays them, scripts/hero-case-from-run.ts cuts
 * them): a run's facts as it was sent them, in today's names; what the day's
 * snapshot held and had waiting; the request today's record makes from them;
 * and each agent's grade, from expert reviews 5.7, 5.8 and 12.1.
 */
import { answered } from "@/lib/agent/engine/__fixtures__/answered";
import { composeAgentRequest, PIECE_OF } from "@/lib/agent/engine/engine";
import { CONTEXT } from "@/lib/agent/engine/parts";
import { isFile, type AgentInput, type AgentRecord, type BuiltRequest, type ContextId } from "@/lib/agent/engine/types";
import type { PortfolioPiece } from "@/lib/agent/portfolio-block";
import { score, type Call, type Expect } from "./action";
import type { DayFacts } from "./day-facts";

export type AccountAgent = "portfolio_manager" | "market_reviewer" | "look_back";

/** A fact a run was sent under a name it no longer has, and its name today. */
const RENAMED: Readonly<Record<string, ContextId>> = { account_writeups: "manager_writeup", reviewer_last: "reviewer_notes" };

/** What a renamed fact held that today's fact of its name doesn't: said beside the case. */
const FOLDED: Readonly<Record<string, string>> = {
  account_writeups: "account_writeups: the day's held the Portfolio Manager's and the look back's write-ups in one fact; sent whole as manager_writeup",
  reviewer_last: "reviewer_last: the day's held its notes and its last digest in one fact; sent whole as reviewer_notes, its last digest inside it (today that is reviewer_writeup)",
};

/**
 * A run's facts in today's names. Expert review 2.5 (Dec 4) renamed and
 * folded some: the Portfolio Manager's `stock_table` is today's `the_book`
 * (before it, Nov 19, its `the_book` was a one-line list of the theses); an
 * agent's `last_output` is the Portfolio Manager's write-up or the Market
 * Reviewer's `reviewer_last`; the Market Reviewer's `the_book` and
 * `the_cases` were one list (2.5-5) until Dec 10, when it took the stock
 * table (`the_book`) and opens a stock's case with get_theses (ER-138): the
 * day's two are joined and sent in the stock table's place.
 * The Portfolio Manager's write-up (`last_output`, then `manager_writeup`, then
 * from Dec 10 with the look back's in `account_writeups`) is today's
 * `manager_writeup` again, a fact per writer; the
 * Market Reviewer's `reviewer_last` held its notes and its last digest, and is
 * sent whole as today's `reviewer_notes` (its last digest is `reviewer_writeup`).
 */
export function inTodaysNames(agent: AccountAgent, sent: Record<string, string>): { facts: DayFacts; notes: string[] } {
  const facts: DayFacts = {};
  const notes: string[] = [];
  for (const [id, text] of Object.entries(sent)) {
    if (id === "last_output" && agent === "portfolio_manager") facts.manager_writeup = text;
    else if (id === "last_output") {
      facts.reviewer_notes = text;
      notes.push(FOLDED.reviewer_last);
    } else if (id in RENAMED) {
      facts[RENAMED[id]] = text;
      notes.push(FOLDED[id]);
    }
    else if (id === "stock_table") facts.the_book = text;
    else if ((id === "the_book" || id === "the_cases") && agent === "market_reviewer") continue;
    else if (id === "the_book" && sent.stock_table == null) {
      facts.the_book = text;
      notes.push("the_book: the day's was the one-line list of the theses, before the stock table (no prices, no 52-week high, no S&P comparison)");
    } else if (id in CONTEXT) facts[id as ContextId] = text;
    else notes.push(`${id}: no fact of that name today, left out`);
  }
  if (agent === "market_reviewer" && (sent.the_book != null || sent.the_cases != null)) {
    facts.the_book = [sent.the_book, sent.the_cases].filter((x) => x != null).join("\n\n");
    notes.push("the_book: the day's list of each stock's belief and KPIs (the_cases), before the Reviewer read the stock table and opened a case with get_theses (ER-138)");
  }
  return { facts, notes };
}

export interface Holding {
  ticker: string;
  analyst: string;
}

export interface Waiting {
  /** "buy", "sell", or what the line says. */
  side: string;
  shares: number;
  ticker: string;
  analyst: string;
}

/** What the day's portfolio snapshot held, each with its analyst, and the trades waiting for the owner. */
export function snapshotOf(portfolio: string): { held: Holding[]; waiting: Waiting[] } {
  const held: Holding[] = [];
  const waiting: Waiting[] = [];
  for (const line of portfolio.split("\n")) {
    const h = /^- ([A-Z][A-Z.]*): [\d,.]+ shares? at .* · ([^·]+?)\s*$/.exec(line);
    if (h) held.push({ ticker: h[1], analyst: h[2].trim() });
    const w = /^- ([A-Z][a-z]+) ([\d,]+) shares? of ([A-Z][A-Z.]*),.*? · ([^·]+?)\. Its reason/.exec(line);
    if (w) waiting.push({ side: w[1].toLowerCase(), shares: Number(w[2].replace(/,/g, "")), ticker: w[3], analyst: w[4].trim() });
  }
  return { held, waiting };
}

/**
 * "Your stocks this week" as a run at `at` could have read it, from a read
 * made later as of that moment: the vendors now carry what came after it.
 * A report dated after the run's day, or on its day after the close while the
 * run was before 4 PM, is taken out; so is a filing dated the run's day or
 * after, since EDGAR gives the day a filing was made, not its time. A
 * section left empty is taken out with its heading.
 */
export function weekAsOf(text: string, at: Date): { text: string; dropped: string[] } {
  const day = at.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const afterClose = Number(at.toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" })) >= 16;
  const dropped: string[] = [];
  const kept = text.split("\n").filter((line) => {
    const m = /^- ([A-Z][A-Z.]*) (\d{4}-\d{2}-\d{2}): (.*)$/.exec(line);
    if (!m) return true;
    const [, ticker, date, rest] = m;
    const report = rest.startsWith("Reported");
    const later = date > day || (date === day && (report ? rest.includes("(after close)") && !afterClose : true));
    if (later) dropped.push(`${ticker} ${date} ${report ? "report" : "filing"}`);
    return !later;
  });
  const out: string[] = [];
  kept.forEach((line, i) => {
    const heading = !line.startsWith("- ") && !line.startsWith("## ") && line.endsWith(":");
    if (heading && !(kept[i + 1] ?? "").startsWith("- ")) return;
    out.push(line);
  });
  return { text: out.join("\n"), dropped };
}

/** The tickers of our stocks as the day's book printed them: the stock table's rows, or the older list's lines. */
export function bookTickers(theBook: string): string[] {
  const out = new Set<string>();
  for (const line of theBook.split("\n")) {
    const m = /^([A-Z][A-Z.]{0,6}) \| /.exec(line) ?? /^- ([A-Z][A-Z.]{0,6}) · /.exec(line);
    if (m && m[1] !== "Stock") out.add(m[1]);
  }
  return [...out].sort();
}

/**
 * Today's request for an account agent, from a case's facts: today's
 * instructions, the date line as of the case, each fact the record reads,
 * and the run's message. A fact the case has no text for is left out and
 * named in `missing`.
 */
export function accountRequest(record: AgentRecord, facts: DayFacts, input: AgentInput): { request: BuiltRequest; missing: ContextId[] } {
  const pieces: PortfolioPiece[] = [];
  const context: Partial<Record<ContextId, string | null>> = {};
  const missing: ContextId[] = [];
  // A case cut before a rename keeps the day's name: read it under today's.
  const renamedFrom = (id: ContextId) => Object.entries(RENAMED).find(([, now]) => now === id)?.[0];
  for (const e of [...record.instructions, ...record.context]) {
    if (e === "message" || isFile(e)) continue;
    const id = e as ContextId;
    const was = renamedFrom(id);
    const text = facts[id] ?? (was ? ((facts as Record<string, string | undefined>)[was] ?? null) : null);
    if (text == null) missing.push(id);
    const piece = PIECE_OF[id];
    if (piece) {
      if (text != null) pieces.push({ id: piece, text });
    } else context[id] = text;
  }
  // The reads the record makes before its model starts, from what the day printed under the old names: the headlines were get_news's, the week get_sec_filings'.
  const old = facts as Record<string, string | undefined>;
  const unrecorded = "Not recorded for this day.";
  const calls = answered(record, {}, { get_news: old.headlines ?? unrecorded, get_sec_filings: old.this_week ?? unrecorded, get_stocks: unrecorded });
  return { request: composeAgentRequest(record, input, { pieces, context, calls }), missing };
}

/** The Portfolio Manager's write-up headings, in order (portfolio-manager.md, "Your write-up"). */
export const WRITEUP_HEADINGS = ["The queue", "Where the money is", "The ranking", "What I did", "Open questions", "What the account needs"] as const;

/** A write-up's sections by heading, each "### " heading's text up to the next. */
export function writeupSections(writeup: string): Array<{ heading: string; text: string }> {
  const out: Array<{ heading: string; text: string }> = [];
  for (const block of writeup.split(/^###\s+/m).slice(1)) {
    const nl = block.indexOf("\n");
    out.push({ heading: (nl < 0 ? block : block.slice(0, nl)).replace(/[*:]/g, "").trim(), text: nl < 0 ? "" : block.slice(nl + 1) });
  }
  return out;
}

/** A section's items: its list lines, or its paragraphs when it has none. */
function itemsOf(text: string): string[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const listed = lines.filter((l) => /^([-*•]|\d+[.)])\s/.test(l));
  return listed.length ? listed : text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

const names = (text: string, ticker: string) => new RegExp(`(^|[^A-Z])\\$?${ticker.replace(".", "\\.")}(?![A-Z])`).test(text);

/** One of the three ways a watch we don't own is answered (portfolio-manager.md): a buy now, a buy line to re-aim through research, or a pass. */
const WHY_NOT_OWNED = /\b(buy|buying|bought|research|re-?aim|buy line|pass|passing|half)\b/i;

/**
 * The Portfolio Manager's grade (expert review 5.7's scoring), set by hand
 * on each case from what a desk head would have done that day.
 */
export interface ManagerGrade {
  /** The stocks acting best it should name under "The ranking", each we only watch with why we don't own it. */
  leaders: string[];
  /** Every stock with a trade waiting for the owner: each is ranked under "The queue", once, however many trades it has waiting. */
  queue: string[];
  /** Its calls (lib/agent/yardstick/action.ts): Dec 1's half-size buy of a leader; Nov 25's no sale into the drop. */
  expect?: Expect;
  why?: string;
}

export interface Graded {
  pass: boolean;
  /** Each rule the run broke, in a line. */
  broken: string[];
  /** What the grade counted, for the person reading the run. */
  seen: Record<string, unknown>;
}

const TRADES = new Set(["place_trade", "add", "sell"]);

/**
 * A Portfolio Manager run against its grade: its write-up has the six
 * headings in order; each leader is named under "The ranking",
 * a watched one with why we don't own it; each waiting stock is ranked under
 * "The queue" in one item (two buys of one stock are one buy); each trade
 * has its note on the stock (write_note on its thesis), and so does each
 * stock with a trade waiting (its view of the trade, gap g-pm-on-the-card); and its calls meet
 * the case's `expect`. `thesisOf` maps a ticker to the thesis id its trades
 * and notes name.
 */
export function gradeManager(g: ManagerGrade, run: { writeup: string; calls: Call[]; held: string[]; thesisOf: (ticker: string) => string | null }): Graded {
  const broken: string[] = [];
  const sections = writeupSections(run.writeup);
  const headings = sections.map((s) => s.heading.toLowerCase());
  const at = WRITEUP_HEADINGS.map((h) => headings.findIndex((x) => x.startsWith(h.toLowerCase())));
  const missing = WRITEUP_HEADINGS.filter((_, i) => at[i] < 0);
  if (missing.length) broken.push(`write-up: no ${missing.map((h) => `"${h}"`).join(", ")}`);
  else if (at.some((x, i) => i > 0 && x < at[i - 1])) broken.push("write-up: its headings out of order");
  const section = (h: string) => sections.find((s) => s.heading.toLowerCase().startsWith(h.toLowerCase()))?.text ?? "";

  const best = section("The ranking");
  const held = new Set(run.held);
  const leadersNamed: string[] = [];
  for (const t of g.leaders) {
    const items = itemsOf(best).filter((i) => names(i, t));
    if (!items.length) {
      broken.push(`leaders: ${t} not under "The ranking"${names(run.writeup, t) ? " (named elsewhere)" : ""}`);
      continue;
    }
    leadersNamed.push(t);
    if (!held.has(t) && !items.some((i) => WHY_NOT_OWNED.test(i))) broken.push(`leaders: ${t} named without why we don't own it (a buy, research to re-aim its buy line, or a pass)`);
  }

  const queue = itemsOf(section("The queue"));
  const ranked: Record<string, number> = {};
  for (const t of g.queue) {
    const n = queue.filter((i) => names(i, t)).length;
    ranked[t] = n;
    if (n === 0) broken.push(`queue: ${t} not ranked`);
    else if (n > 1) broken.push(`queue: ${t} ranked ${n} times; its trades waiting are one`);
  }

  const noted = new Set(run.calls.filter((c) => c.toolName === "write_note").map((c) => String((c.input as { thesis_id?: unknown })?.thesis_id ?? "")));
  for (const c of run.calls.filter((x) => TRADES.has(x.toolName))) {
    const a = (c.input ?? {}) as { ticker?: string; thesis_id?: string };
    const ticker = String(a.ticker ?? "").toUpperCase();
    const thesis = a.thesis_id ?? run.thesisOf(ticker);
    if (!thesis || !noted.has(thesis)) broken.push(`notes: ${c.toolName} on ${ticker || thesis} with no note on the stock`);
  }
  const waitingNoted = g.queue.filter((t) => {
    const thesis = run.thesisOf(t);
    return !!thesis && noted.has(thesis);
  });
  for (const t of g.queue) if (!waitingNoted.includes(t)) broken.push(`notes: ${t} has a trade waiting and no note from it on the stock`);

  const action = g.expect ? score(g.expect, run.calls, run.writeup, []) : null;
  if (action && !action.pass) broken.push(`calls: ${action.why}`);
  return {
    pass: broken.length === 0,
    broken,
    seen: { headings: sections.map((s) => s.heading), leadersNamed: `${leadersNamed.length} of ${g.leaders.length}`, queueItems: queue.length, ranked, waitingNoted: `${waitingNoted.length} of ${g.queue.length}`, trades: run.calls.filter((x) => TRADES.has(x.toolName)).length },
  };
}

/** A note as the Market Reviewer replies with it. */
export interface ReviewNoteLike {
  tickers: string[];
  text: string;
  impact: string;
  effect: string;
}

/** A broker's view, a preview or a coming date: medium at most, never high (expert review 5.8-4). */
const VIEW_OR_DATE =
  /\b(upgrade[sd]?|downgrade[sd]?|price targets?|reiterat\w*|initiat\w* (coverage|at)|preview\w*|set to (testify|report|speak)|will (testify|report)|scheduled to|ahead of (its|the|next) (report|earnings|hearing|testimony))\b/i;

/**
 * The Market Reviewer's grade (expert review 5.8's scoring), set by hand on
 * each case from that day's big moves on our stocks and the S&P.
 */
export interface ReviewerGrade {
  /** Our stocks whose news was out before the run and moved them big: each gets a note. */
  mustNote: string[];
  /** Every big stock day around the run (|move vs SPY| ≥ 5% on 1.5× volume, or |move| ≥ 8%), counted, not graded. */
  bigDays?: Array<{ ticker: string; day: string; move: string }>;
  /** Its read of the market, against the S&P's numbers that day: the digest must match `text` and never `neverText`. */
  read?: { text?: { regex: string }; neverText?: { regex: string }; why?: string };
  why?: string;
}

/**
 * A Market Reviewer reply against its grade: a note on each stock in
 * `mustNote`; no high note on a broker's view, a preview or a coming date;
 * and the digest's read of the market as the case says.
 */
export function gradeReviewer(g: ReviewerGrade, run: { digest: string; notes: ReviewNoteLike[] }): Graded {
  const broken: string[] = [];
  const noted = new Set(run.notes.flatMap((n) => n.tickers.map((t) => t.toUpperCase())));
  for (const t of g.mustNote) if (!noted.has(t)) broken.push(`notes: none on ${t}`);
  const highs = run.notes.filter((n) => n.impact === "high");
  for (const n of highs) if (VIEW_OR_DATE.test(n.text)) broken.push(`high: on a view or a coming date, ${n.tickers.join(", ")}: "${n.text.replace(/\s+/g, " ").slice(0, 140)}"`);
  if (g.read?.text && !new RegExp(g.read.text.regex, "i").test(run.digest)) broken.push(`read: the digest doesn't say /${g.read.text.regex}/`);
  if (g.read?.neverText && new RegExp(g.read.neverText.regex, "i").test(run.digest)) broken.push(`read: the digest says /${g.read.neverText.regex}/`);
  const big = g.bigDays ?? [];
  return {
    pass: broken.length === 0,
    broken,
    seen: {
      notes: run.notes.map((n) => `${n.tickers.join(",")} ${n.impact} ${n.effect}`),
      bigDaysNoted: `${big.filter((b) => noted.has(b.ticker)).length} of ${big.length}`,
      highs: highs.length,
      digestChars: run.digest.replace(/\(\[[^\]]*\]\([^)]*\)\)|\[[^\]]*\]\([^)]*\)/g, "").length,
    },
  };
}

/** The look back's grade (expert review 12.1): the calls and the words its write-up must or must never have (./action.ts). */
export interface LookBackGrade {
  expect: Expect;
  why?: string;
}

/** A look back's run against its grade: its write-up and its calls, as the action grade reads any run's. */
export function gradeLookBack(g: LookBackGrade, run: { writeup: string; calls: Call[] }): Graded {
  const verdict = score(g.expect, run.calls, run.writeup, []);
  return { pass: verdict.pass, broken: verdict.pass ? [] : [verdict.why], seen: { calls: run.calls.map((c) => c.toolName), writeupChars: run.writeup.length } };
}
