/**
 * row-for-model.ts — one stock's row as an agent reads it, at a depth
 * (docs/plans/TOOLS.md §2).
 *
 * A stock is read at one of three depths, the same rule in every run:
 * - `line`: one line of the stock table (lib/agent/stock-table.ts), or a
 *   passed or dropped stock's line (lib/agent/passed-line.ts). A list read
 *   defaults to it.
 * - `row`: the work list's depth (the stocks a run is about, sent by the
 *   book's loader, lib/agent/context/the-book.ts): the facts a look rests on,
 *   the long texts by their first sentence or paragraph, the triggers without
 *   their reasons, Activity since the last look.
 * - `full`: everything. A stock read by name comes full.
 *
 * ROW_FIELDS is the whole of it, one line per field: its name, what it is,
 * when it is included, the depth it first appears at (and what `row` carries
 * of it when that is less), and how its value is read off the saved row. A
 * field with nothing to say is left off. To stop sending a field, delete its
 * line. The situations page prints this table (lib/docs/situations-library.ts),
 * so the page and the code can't differ.
 *
 * The screen's source citations (`[STRUCTURED:…]`, `[WEB:…]`) are stripped
 * from every text here. Pure: a saved row or a recorded one builds the same way.
 */
import { situationSaid, type SituationCode } from "@/lib/agent/situations";
import { firstParagraph, stripCitationTags } from "@/lib/thesis/clean-text";
import { writtenNote } from "@/lib/agent/triggers/note";
import { streetLine } from "@/lib/market-data/street-consensus";
import { lineWords, type LineState } from "@/lib/agent/triggers/distance";
import { expectedByWords, expectedToWords, getSetup, NO_SETUP_FITS, triggersReadEventDate } from "@/lib/agent/knowledge/setups";
import { tradingDaysBetween } from "@/lib/market-hours";
import { waitingTradeWords, waitingVerb } from "@/lib/proposals/waiting-words";
import { closeAgainstWords } from "@/lib/proposals/card-close";
import { daysLeftWords } from "@/lib/proposals/card-life";
import { asFiredLine } from "@/lib/proposals/staged";
import { shortIds } from "@/lib/agent/triggers/short-id";
import { shareOfMove } from "@/lib/agent/expectation";
import { firstSentence } from "@/lib/portfolio/snapshot";

/** A text's first sentence, ending "…" when more was cut: a row says it is short of the whole. */
function sentenceCut(t: string): string | null {
  const first = firstSentence(t);
  return first && first !== t.replace(/\s+/g, " ").trim() ? `${first} …` : first;
}

/** The facts a row carries beside the thesis's own columns; the builder reads them, the model never sees them raw. */
export const ROW_FACTS = ["position", "proposals", "price", "chart", "inheritedTriggers"] as const;
/**
 * Where the stock's lines are (expert review 2.1, 2.2): each price trigger's
 * line today, whether a buy trigger is on the ladder, the holding's floor and
 * the account. The live read always carries them; a recorded case read before
 * them has none until scripts/backfill-case-facts.ts fills them, and its row
 * then leaves those words off.
 */
export const LINE_FACTS = ["lines", "hasBuy", "floorId", "equity", "watchedSince"] as const;
/**
 * What the buy expected and what waits on the stock (expert review 2.4): the
 * expectation, another thesis's trade waiting on the ticker, and a waiting
 * sale's first proposal. A recorded case read before them has none, and its
 * row leaves those lines off.
 */
export const BUY_FACTS = ["expectation", "waitingElsewhere", "firstSale"] as const;
/** The holding's analyst's most in one stock (expert review F4): the position line says how far over it the holding is. A recorded case read before it has none, and its line leaves it off. */
export const SIZE_FACTS = ["mostInOne"] as const;

type Row = Record<string, unknown>;

/** How deep a stock is read: a line, the work list's row, or everything. */
export const DEPTHS = ["line", "row", "full"] as const;
export type Depth = (typeof DEPTHS)[number];

/** The depth a row is built at; `full` when unsaid. A `line` is the stock table's, never built here. */
export interface RowAsk {
  depth?: Depth;
}

/** The screen's citations and markdown bold, off a text the model reads. */
export function stripSourceTags(s: string): string {
  return stripCitationTags(s.replace(/\*\*/g, ""));
}

// ── Values off a saved or recorded row ─────────────────────────────────────

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const date = (v: unknown): Date | null => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string" && v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; }
  return null;
};
const obj = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const list = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strings = (v: unknown): string[] => list(v).map((x) => (typeof x === "string" ? stripSourceTags(x) : "")).filter(Boolean);

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number, places = 1) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(places)}%`;
const ET = { timeZone: "America/New_York" } as const;
/** `MM-DD HH:MM ET`. */
const etStamp = (d: Date) => `${d.toLocaleDateString("en-US", { ...ET, month: "2-digit", day: "2-digit" }).replace("/", "-")} ${d.toLocaleTimeString("en-GB", { ...ET, hour: "2-digit", minute: "2-digit", hour12: false })} ET`;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** `Nov 13 09:50 ET`. */
const etDayTime = (d: Date) => `${d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" })} ${d.toLocaleTimeString("en-GB", { ...ET, hour: "2-digit", minute: "2-digit", hour12: false })} ET`;

function stance(status: unknown): string {
  switch (status) {
    case "HOLDING": return "held";
    case "WATCHING": return "watch";
    case "PROMOTED": return "promoted";
    default: return String(status ?? "").toLowerCase();
  }
}

/**
 * The stock's write-up, read off the `writerRun` fact (get_theses: the newest
 * THESIS_WRITER run on the stock): a seed with no claim has none yet, and a
 * failed run is said with its date, so the morning run dispatches again
 * (step 12, part 1). Nothing silent.
 */
function writeUp(row: Row): { noClaim: boolean; failedOn: Date | null } {
  const w = obj(row.writerRun) as { status?: string; startedAt?: unknown } | null;
  return { noClaim: row.direction === null && !str(row.coreBelief), failedOn: w?.status === "FAILED" ? date(w.startedAt) : null };
}

/** When the research was written and at what price; how to get the whole thing. */
function researchLine(row: Row): string {
  const ago = (n: number) => `${n} day${n === 1 ? "" : "s"} ago`;
  const updatedAt = date(row.researchUpdatedAt);
  const updated = updatedAt ? isoDay(updatedAt) : null;
  const w = obj(row.researchWritten) as { on?: string; price?: number; daysAgo?: number } | null;
  const age = num(obj(row.researchAge)?.daysOld);
  const priceThen = num(row.researchPriceThen);
  const { noClaim, failedOn } = writeUp(row);
  let line: string;
  if (w?.on && num(w.price) != null) {
    // The writer's save gives the date and the price together; a later edit of a research field is said as an edit, never as the date of the writing.
    line = `Written ${w.on} at ${money(w.price!)}${num(w.daysAgo) != null ? `, ${ago(w.daysAgo!)}` : ""}${updated && updated > w.on ? `, edited ${updated}` : ""}.`;
  } else if (updated && !noClaim) {
    line = `Written ${updated}${priceThen != null ? ` at ${money(priceThen)}` : ""}${age != null ? `, ${ago(age)}` : ""}.`;
  } else if (noClaim) {
    line = failedOn ? `No write-up yet; the last write-up failed ${isoDay(failedOn)}.` : "No write-up yet.";
  } else {
    line = "No research written yet.";
  }
  if (failedOn && !noClaim) line += ` The newest write-up failed ${isoDay(failedOn)}.`;
  return line;
}

// ── The short row and the full row ─────────────────────────────────────────

type TriggerLine = { id?: string; says?: string; rationale?: string; lastFiredAt?: string; setBy?: string; level?: string; ownerSetAt?: string; was?: string };

/** Who set the trigger. The owner's says when and what it was before ("set by the owner Nov 12, was $850"; to an agent "you" is the agent), where the stock's Activity still shows the change. */
function whoSet(t: TriggerLine): string | null {
  const at = date(t.ownerSetAt);
  switch (t.setBy) {
    case "PRINCIPAL": return at ? `set by the owner ${at.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" })}${t.was ? `, was ${t.was}` : ""}` : "set by hand";
    case "DEFAULT": return "a default rule";
    default: return null;
  }
}

/**
 * Every rule on the stock as a sentence: the stock's own, each with its id
 * and the reason someone wrote (`writtenNote`; a template's is left off),
 * then the ones it inherits, marked. An inherited rule's
 * reason is the analyst's or the account's standing text and would repeat on
 * every stock of theirs, so it travels only on a rung that fired; so does its
 * id, which a run answering the fire names as trigger_id. An inherited rule
 * that has not fired carries no id: it is not the stock's to edit or remove
 * (PBH 09-23, no rules of its own, two runs named the account's for removal).
 */
/** A trigger's id as the stock's row shows it: its short form among the row's triggers and the rules it inherits (triggers/short-id.ts). */
export function rowTriggerId(row: Row | null | undefined, id: string): string {
  if (!row) return id;
  return shortIds([id, ...[...list<TriggerLine>(row.triggers), ...list<TriggerLine>(row.inheritedTriggers)].flatMap((t) => (t.id ? [t.id] : []))]).get(id) ?? id;
}

function triggerLines(row: Row, depth: Depth): string[] {
  // At row depth a trigger is its sentence, no reason; the rules every stock inherits that haven't fired are said once above the rows.
  const row_ = depth === "row";
  const note = (t: TriggerLine) => {
    if (row_) return null;
    const written = writtenNote({ rationale: t.rationale, source: t.setBy });
    return written ? `"${stripSourceTags(written)}"` : null;
  };
  // Where each line is today and how far the price is from it (the trigger check's reader, priced in get_theses).
  const lines = obj(row.lines) ?? {};
  const where = (t: TriggerLine) => {
    const ls = list<LineState>(t.id ? lines[t.id] : null);
    return ls.length ? ls.map(lineWords).join("; ") : null;
  };
  // Each id cut to its short form among the row's triggers (triggers/short-id.ts): the tools take either.
  const idOf = (t: TriggerLine) => (t.id ? rowTriggerId(row, t.id) : t.id);
  const own = list<TriggerLine>(row.triggers).map((t) => {
    const fired = date(t.lastFiredAt);
    return [t.says ?? "", where(t), fired ? `fired ${etStamp(fired)}` : null, whoSet(t), note(t)]
      .filter(Boolean)
      .join(" · ") + ` [id ${idOf(t)}]`;
  });
  const inherited = list<TriggerLine>(row.inheritedTriggers).flatMap((t) => {
    const fired = date(t.lastFiredAt);
    if (row_ && !fired) return [];
    return [
      [t.says ?? "", where(t), "inherited", fired ? `fired ${etStamp(fired)}` : null, fired ? note(t) : null]
        .filter(Boolean)
        .join(" · ") + (fired ? ` [id ${idOf(t)}]` : ""),
    ];
  });
  // A holding with nothing of its own beyond the floor, and a watch with no buy, said as facts.
  const bare =
    row.status === "HOLDING"
      ? row.beyondTheFloor !== 0
        ? []
        : own.length
          ? ["No holding trigger besides the floor."]
          : ["No trigger of its own."]
      : row.hasBuy === false
        ? ["No buy trigger."]
        : [];
  return [...own, ...bare, ...inherited];
}

/** The rules every stock of one status inherits and that haven't fired, by sentence, once: a read at row depth says them above its rows. */
export function inheritedOnce(rows: Row[]): string[] {
  const said = (status: string) => [
    ...new Set(
      rows
        .filter((r) => (status === "HOLDING" ? r.status === "HOLDING" : r.status !== "HOLDING"))
        .flatMap((r) => list<TriggerLine>(r.inheritedTriggers).filter((t) => !date(t.lastFiredAt)).map((t) => t.says ?? ""))
        .filter(Boolean),
    ),
  ];
  const held = said("HOLDING");
  const watched = said("WATCHING");
  return [
    ...(held.length ? [`Every holding also inherits these rules from its analyst and the account: ${held.join("; ")}.`] : []),
    ...(watched.length ? [`Every watch also inherits these rules from its analyst and the account: ${watched.join("; ")}.`] : []),
  ];
}

const shortDate = (d: Date) => d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" });
/** The read's own time: when the row was resolved, else when its price printed. A recorded row replays the same. */
const readAt = (row: Row) => date(obj(row.resolved)?.resolvedAt) ?? date(obj(row.price)?.asOf) ?? new Date();
const daysSince = (d: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));

/** A watch: "Watched since Sep 28 at $90.51: +24.6%." */
function watchedLine(row: Row, price: number | null): string | null {
  const w = obj(row.watchedSince);
  const at = date(w?.at);
  const then = num(w?.price);
  if (row.status === "HOLDING" || !at || then == null || !(then > 0)) return null;
  return `Watched since ${shortDate(at)} at ${money(then)}${price != null ? `: ${pct(((price - then) / then) * 100)}` : ""}.`;
}

function positionLine(row: Row, price: number | null): string | null {
  const pos = obj(row.position);
  if (!pos || row.status !== "HOLDING") return null;
  const qty = num(pos.quantity);
  const avg = num(pos.avgCost);
  if (qty == null || avg == null) return null;
  const opened = date(pos.openedAt);
  const peak = num(pos.peakPrice);
  const equity = num(row.equity);
  const parts = [`${qty} sh at ${money(avg)}`];
  if (price != null) {
    const worth = qty * price;
    parts[0] += ` → ${money(price)} (${pct(((price - avg) / avg) * 100)}), worth ${money0(worth)}${equity != null && equity > 0 ? `, ${((worth / equity) * 100).toFixed(1)}% of the account` : ""}`;
    // Over the analyst's most in one stock, however it got there (a rise, a buy before the setting, the owner's hand). The
    // setting limits new buys and adds, not a holding's size; the size is a fact the agent weighs (F4, g-over-most-in-one).
    const most = num(row.mostInOne);
    if (most != null && worth > most) parts.push(`${money0(worth - most)} over this analyst's ${money0(most)} most in one stock, which limits new buys and adds, not a holding's size`);
  }
  if (opened) {
    const n = daysSince(opened, readAt(row));
    parts.push(`bought ${shortDate(opened)}, ${n} day${n === 1 ? "" : "s"} ago`);
  }
  if (peak != null) {
    const high = price != null ? Math.max(peak, price) : peak;
    const off = price != null ? ((high - price) / high) * 100 : null;
    parts.push(`high since we bought ${money(high)}${off != null ? (off < 0.05 ? ", the price at it now" : `, now ${off.toFixed(1)}% under it`) : ""}`);
  }
  return parts.join("; ");
}

/**
 * A holding's floor: the tightest protective sale on its ladder, its line in
 * dollars today, who set it, how far the price is from it, and what the
 * position loses (or keeps) from what we paid if it fires, against the account.
 */
function floorLine(row: Row): string | null {
  // A row read before the floor was a fact (a recorded case) says nothing; null is a holding with no floor.
  if (row.status !== "HOLDING" || row.floorId === undefined) return null;
  const id = str(row.floorId);
  if (!id) return "None: no sale trigger protects this holding.";
  const t = [...list<TriggerLine>(row.triggers), ...list<TriggerLine>(row.inheritedTriggers)].find((x) => x.id === id);
  const line = list<LineState>(obj(row.lines)?.[id])[0];
  if (!t || !line) return t?.says ?? null;
  const pos = obj(row.position);
  const qty = num(pos?.quantity);
  const avg = num(pos?.avgCost);
  const equity = num(row.equity);
  const who = t.level && t.level !== "THESIS" ? "inherited" : whoSet(t);
  const away = line.met
    ? `the price ${line.pastPct != null ? `${Math.abs(line.pastPct).toFixed(1)}% under it` : "past it"}`
    : `${Math.abs(line.toLinePct).toFixed(1)}% ${line.toLinePct < 0 ? "below" : "above"} the price`;
  let atIt = "";
  if (qty != null && avg != null) {
    const short = row.direction === "SHORT";
    const result = (short ? avg - line.low : line.low - avg) * qty;
    const share = equity != null && equity > 0 ? `, ${((Math.abs(result) / equity) * 100).toFixed(1)}% of the account` : "";
    atIt = `; at it the position ${result < 0 ? "loses" : "keeps"} ${money0(Math.abs(result))} ${result < 0 ? "from cost" : "of gain"}${share}`;
  }
  return `${money(line.low)}${who ? `, ${who}` : ""}: ${away}${atIt}.`;
}

/**
 * The trade on the stock that waits for the owner: what it is, when it was
 * proposed and at what price, the move since, the trigger that made it, its
 * order, how many trading days it has left (lib/proposals/card-life.ts), the
 * last close against its line, its limit and a buy's floor
 * (lib/proposals/card-close.ts, expert review 1.13-4), and its reason. Any run
 * on the stock can leave it, withdraw it or replace it (lib/proposals/one-card.ts).
 */
function proposalLine(row: Row, depth: Depth): string | null {
  const props = list<{ side?: string; intent?: string | null; quantity?: number; createdAt?: unknown; expiresAt?: unknown; rationale?: unknown; proposedPrice?: unknown; triggerIds?: unknown; moveTo?: unknown; firedLine?: unknown; limitPrice?: unknown; orderWords?: unknown; floor?: unknown }>(row.proposals);
  const chart = obj(row.chart);
  if (props.length === 0) return null;
  const now = num(obj(row.price)?.current);
  const says = new Map([...list<TriggerLine>(row.triggers), ...list<TriggerLine>(row.inheritedTriggers)].map((t) => [t.id, t.says] as const));
  const first = obj(row.firstSale);
  return props
    .map((p) => {
      // What it is, when and at what price, the move since; a sale also since the first sale on the holding (the snapshot's words too, lib/proposals/waiting-words.ts).
      const firstAt = date(first?.at);
      const parts = [
        waitingTradeWords({
          verb: waitingVerb(p.side, p.intent),
          to: str(p.moveTo),
          qty: num(p.quantity),
          placed: date(p.createdAt),
          then: num(p.proposedPrice),
          now,
          first: first && firstAt ? { at: firstAt, price: num(first.price), count: num(first.count) ?? 1 } : null,
        }),
      ];
      const ids = list<string>(p.triggerIds).filter((x) => typeof x === "string");
      const fired = ids.map((id) => says.get(id)).filter((x): x is string => typeof x === "string" && x.length > 0);
      if (fired.length) parts.push(`made by "${fired.join('" and "')}"`);
      else if (ids.length) parts.push("made by a trigger no longer on the stock");
      const order = str(p.orderWords);
      if (order) parts.push(`its order ${order}`);
      const expires = date(p.expiresAt);
      if (expires) parts.push(`waits for the owner: ${daysLeftWords(readAt(row), expires)}`);
      const close = closeAgainstWords({ close: num(chart?.lastClose), asOf: str(chart?.asOf), line: asFiredLine(p.firedLine), limit: num(p.limitPrice), floor: num(p.floor) });
      if (close) parts.push(close.replace(/^The last close/, "the last close"));
      const why = str(p.rationale);
      const reason = why ? (depth === "row" ? sentenceCut(stripSourceTags(why)) : stripSourceTags(why)) : null;
      return parts.join("; ") + (reason ? `. Its reason: ${reason}` : "");
    })
    .join("; ");
}

/** Another thesis's trade waiting on the ticker: whose, what, its size against the account, when and at what price, the move since, a buy's floor. */
function waitingElsewhereLine(row: Row): string | null {
  const cards = list<Row>(row.waitingElsewhere);
  if (!cards.length) return null;
  const now = num(obj(row.price)?.current);
  return cards
    .map((c) => {
      const verb = c.side === "SELL" ? (c.intent === "PARTIAL_CLOSE" ? "trim" : "sale") : c.intent === "ADD" ? "add" : "buy";
      const qty = num(c.quantity);
      const then = num(c.proposedPrice);
      const at = now ?? then;
      const equity = num(c.equity);
      const worth = qty != null && at != null ? qty * at : null;
      const size = worth != null ? ` (${money0(worth)}${equity != null && equity > 0 ? `, ${((worth / equity) * 100).toFixed(1)}% of the account` : ""})` : "";
      const placed = date(c.createdAt);
      const floor = num(c.floor);
      return [
        `${str(c.analyst) ? `${c.analyst}'s` : "A"} ${verb} of ${qty ?? "?"} sh${size}`,
        placed ? `placed ${etDayTime(placed)}${then != null ? ` at ${money(then)}` : ""}${then != null && now != null && then > 0 ? `, ${pct(((now - then) / then) * 100)} since` : ""}` : null,
        floor != null ? `its floor ${money(floor)}` : null,
      ]
        .filter(Boolean)
        .join(", ");
    })
    .join("; ");
}

const ratio = (room: number, risk: number) => (room >= risk ? `about ${(room / risk).toFixed(1).replace(/\.0$/, "")} to 1` : `about 1 to ${(risk / room).toFixed(1).replace(/\.0$/, "")}`);

/**
 * What the buy expected (a holding) or would expect (a watch), from its
 * playbook (lib/agent/expectation.ts): where to, in about how many trading
 * days, wrong under the floor; and how far along it is, or the room above
 * against the risk below at today's price. Nothing on a playbook that names none.
 */
function expectationLine(row: Row): string | null {
  const e = row.expectation;
  const price = livePrice(row);
  if (e === "no buy") {
    const s = typeof row.setupId === "string" ? getSetup(row.setupId) : undefined;
    return s?.words.expects ? `Its playbook expects ${expectedToWords(s.words.expects.to)} ${expectedByWords(s.words.expects.by)}; it has no buy line to measure from.` : null;
  }
  const x = obj(e);
  if (!x) return null;
  const from = num(x.from);
  const to = num(x.to);
  const days = num(x.tradingDays);
  const floor = num(x.floor);
  const setup = typeof x.setupId === "string" ? getSetup(x.setupId) : undefined;
  if (from == null || days == null) return null;
  // A deadline off the event date says the day (expert review 1.8); one in trading days says how many.
  const by = typeof x.by === "string" ? `by ${shortDate(new Date(`${x.by}T12:00:00Z`))}, ${days} trading days from the buy` : `in about ${days} trading days`;
  const target = (base: number) =>
    to != null
      ? `to ${money(to)} (${pct(((to - base) / base) * 100)}) ${by}`
      : `its playbook expects ${setup?.words.expects ? expectedToWords(setup.words.expects.to) : "a move"} ${by}, and the chart had none above the buy`;
  const wrong = floor != null ? `; wrong under ${money(floor)}` : "";
  if (row.status === "HOLDING") {
    const pos = obj(row.position);
    const paid = num(pos?.avgCost) ?? from;
    const opened = date(pos?.openedAt);
    let line = `Bought${opened ? ` ${shortDate(opened)}` : ""} at ${money(paid)}${setup ? ` on ${setup.words.name}` : ""}, ${target(paid)}${wrong}.`;
    if (price != null && paid > 0) {
      const gain = ((price - paid) / paid) * 100;
      const moved = to != null ? shareOfMove(paid, to, price) : null;
      const share = moved != null ? `, ${moved}% of the move` : "";
      const used = opened ? `, in ${tradingDaysBetween(opened, readAt(row))} of ${days} days` : "";
      line += ` So far ${pct(gain)}${share}${used}.`;
    }
    return line;
  }
  let line = `If bought at ${money(from)}: ${target(from)}${wrong}.`;
  if (price != null && price > 0) {
    if (to == null) return line;
    const room = ((to - price) / price) * 100;
    if (room <= 0) return `${line} Today's ${money(price)} is past it.`;
    const risk = floor != null ? ((price - floor) / price) * 100 : null;
    line += ` From today's ${money(price)}: ${room.toFixed(1)}% of room`;
    line += risk != null && risk > 0 ? ` against ${risk.toFixed(1)}% to the floor, ${ratio(room, risk)}.` : risk != null ? `, the price already under the floor.` : ".";
  }
  return line;
}

function priceLine(row: Row): string | null {
  const p = obj(row.price);
  const current = num(p?.current) ?? num(obj(row.resolved)?.currentPrice);
  if (current == null) return null;
  const dp = num(p?.dayChangePct);
  const at = date(p?.asOf);
  return `${money(current)}${dp != null ? `, ${pct(dp)} today` : ""}${at ? ` (${etStamp(at)})` : ""}`;
}

/** The playbook by name, or that the stock has none: never filed, or filed under none because none fits (the tools' "NONE"), in words. */
function playbookName(row: Row): string {
  const id = str(row.setupId);
  if (id === NO_SETUP_FITS) return "no playbook fits";
  return id ? (getSetup(id)?.words.name ?? id) : "no playbook";
}

/** "outlook bullish" on the stock's line, or that a stock with a view has not been rated yet; nothing on a stock with no view. */
function outlookWord(row: Row): string | null {
  if (row.direction !== "LONG" && row.direction !== "SHORT") return null;
  const outlook = str(row.outlook);
  return outlook ? `outlook ${outlook.toLowerCase()}` : "outlook not rated yet";
}

/** A stock whose playbook's triggers read the event date, with no date: nothing to schedule around (step 12, part 3). */
const catalystDateMissing = (row: Row) => triggersReadEventDate(typeof row.setupId === "string" ? row.setupId : null) && date(row.catalystDate) == null;

function setupLine(row: Row): string | null {
  const s = obj(row.setup) as { id?: string; name?: string } | null;
  if (!s) return null;
  return `${s.name ?? s.id ?? ""}.`;
}


const SLOPE_WORD: Readonly<Record<string, string>> = { RISING: "rising", FLAT: "flat", FALLING: "falling" };

function chartLine(row: Row): string | null {
  const c = obj(row.chart) as Record<string, number | string | null> | null;
  if (!c) return null;
  const n = (k: string) => num(c[k]);
  const price = livePrice(row);
  const rs = [n("rsVsSpy1M") != null ? `1M ${pct(n("rsVsSpy1M")!)}` : null, n("rsVsSpy3M") != null ? `3M ${pct(n("rsVsSpy3M")!)}` : null].filter(Boolean);
  const slope = str(c.sma50Slope) ? SLOPE_WORD[c.sma50Slope as string] : null;
  const high = n("high52w");
  const fromHigh = high != null && price != null && high > 0 ? ((price - high) / high) * 100 : null;
  const atr = n("atr14");
  const parts = [
    n("sma20") != null ? `20d ${money(n("sma20")!)}` : null,
    n("sma50") != null ? `50d ${money(n("sma50")!)}${slope ? `, ${slope}` : ""}` : null,
    n("sma200") != null ? `200d ${money(n("sma200")!)}` : null,
    n("rsi14") != null ? `RSI ${n("rsi14")} (14-day, from the closes and the live price)` : null,
    n("low20") != null && n("high20") != null ? `20d range ${money(n("low20")!)}–${money(n("high20")!)}` : null,
    high != null ? `52w high ${money(high)}${fromHigh != null ? (fromHigh >= 0 ? `, the price ${Math.abs(fromHigh).toFixed(1)}% over it, a new high` : `, the price ${Math.abs(fromHigh).toFixed(1)}% under it`) : ""}` : null,
    atr != null ? `ATR ${money(atr)}${price != null && price > 0 ? ` (${((atr / price) * 100).toFixed(1)}% of the price)` : ""}` : null,
    rs.length ? `vs the S&P ${rs.join(" / ")}` : null,
    n("volumeAvg20") != null ? `20d avg volume ${n("volumeAvg20")! >= 1e6 ? `${(n("volumeAvg20")! / 1e6).toFixed(1)}M` : `${Math.round(n("volumeAvg20")! / 1e3)}K`}` : null,
    n("move5dPct") != null ? `5d ${pct(n("move5dPct")!)}` : null,
    n("move20dPct") != null ? `20d ${pct(n("move20dPct")!)}` : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return `as of the ${str(c.asOf) ?? "last"} close: ${parts.join(" · ")}`;
}

function paperRecord(row: Row): string | null {
  if (row.status !== "PROMOTED") return null;
  const days = num(row.paperTenureDays);
  const pnl = num(row.paperRealizedPnl);
  const reviews = num(row.paperReviewCount);
  const parts = [days != null ? `held ${days} days on paper` : null, pnl != null ? `realized ${money(pnl)}` : null, reviews != null ? `${reviews} review${reviews === 1 ? "" : "s"}` : null].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

export interface RowField {
  key: string;
  /** What the field is, in plain words. */
  what: string;
  /** When it is included: always, or a fact about the stock. */
  when: string;
  /** The depth it first appears at: on the stock table's line too, from the work list's row, or only in full. */
  from: Depth;
  /** What a row carries of it, when that is less than the whole. */
  atRow?: string;
  read: (row: Row, depth: Depth) => unknown;
}

const ALWAYS = "always";
/** The raw log's newest lines, each its time, what changed (the app's title for it) and the price then: no ids, no stored fields. */
const historyLines = (v: unknown): string[] =>
  list<Row>(v).flatMap((h) => {
    const at = date(h?.timestamp);
    const what = str(h?.summary)?.replace(/\s+/g, " ").trim();
    const price = num(h?.priceAtTime);
    return at && what ? [`${etDayTime(at)} · ${what}${price ? ` · at ${money(price)}` : ""}`] : [];
  });
const text = (v: unknown) => (str(v) ? stripSourceTags(v as string) : null);
/** A text whole in full, its first sentence at row depth, ending "…" when more was cut. */
const sentenceAtRow = (v: unknown, depth: Depth) => { const t = text(v); return t && depth === "row" ? sentenceCut(t) : t; };
/** A text whole in full, its first paragraph at row depth (lib/thesis/clean-text.ts), ending "…" when more was cut. */
const paragraphAtRow = (v: unknown, depth: Depth) => {
  const t = text(v);
  if (!t || depth !== "row") return t;
  const first = firstParagraph(t);
  return first && t.trim().split(/\n\s*\n/).length > 1 ? `${first} …` : first;
};
const livePrice = (row: Row) => num(obj(row.price)?.current) ?? num(obj(row.resolved)?.currentPrice);
const bullets = (v: unknown) => strings(list<{ text?: unknown }>(obj(v)?.bullets).map((b) => b?.text));
const playbookLines = (row: Row) => strings(obj(row.setup)?.lines);

/**
 * The row, field by field, in reading order: who it is (the company under
 * the stock line in full); the numbers (the price, the position and its
 * floor, the triggers with where each line is today, a trade waiting, the
 * chart); then the case (the belief, the opinion beside when and at what
 * price it was written, the KPIs, the conviction); then its Activity and
 * Wall Street's view.
 */
export const ROW_FIELDS: readonly RowField[] = [
  { key: "stock", from: "line", what: "The ticker, held or watch, the direction, the playbook by name (or that it has none), the outlook and conviction", when: ALWAYS, read: (r) => [String(r.ticker), stance(r.status), str(r.direction)?.toLowerCase() ?? "no view", playbookName(r), outlookWord(r), str(r.conviction) ? `conviction ${r.conviction}` : null].filter(Boolean).join(" · ") },
  { key: "company", from: "full", what: "What the company sells, to whom and how it makes money", when: ALWAYS, read: (r) => text(r.company) },
  { key: "id", from: "line", what: "The thesis id a note or a trade names", when: ALWAYS, read: (r) => r.id },
  { key: "analyst", from: "line", what: "The analyst that covers it", when: "the read covers more than one analyst", read: (r) => str(r.analyst) },
  { key: "situations", from: "line", what: "Each situation it is in, as its tag: the decision on the table, then why", when: "it is in one", read: (r) => list<SituationCode>(r.situations).map((c) => str(obj(r.situationText)?.[c]) ?? situationSaid(c)) },
  { key: "price", from: "line", what: "The price, the day's move and when it printed", when: ALWAYS, read: (r) => priceLine(r) },
  { key: "watched", from: "row", what: "When we started watching it, the price then, and the move since", when: "it is watched", read: (r) => watchedLine(r, livePrice(r)) },
  { key: "position", from: "row", what: "The shares, what we paid, the gain, what it is worth and its share of the account, how far it is over its analyst's most in one stock when it is, when it was bought, and the high since with how far under it the price is", when: "it is held", read: (r) => positionLine(r, livePrice(r)) },
  { key: "floor", from: "row", what: "The floor: its price today, who set it, how far the price is from it, and what the position loses or keeps from cost at it, against the account", when: "it is held", read: (r) => floorLine(r) },
  { key: "expectation", from: "row", what: "What the buy expected from its playbook: where to, in about how many trading days, and wrong under the floor; on a holding how far along it is, on a watch the room above against the risk below at today's price", when: "its playbook names an expectation", read: (r) => expectationLine(r) },
  { key: "floor_risk", from: "row", what: "How far under what we paid a floor the owner didn't set sits, past the analyst's widest stop and the price that limit puts it at, or that no working floor is left and all of it is at risk; and the structure between it and the price", when: "it is held and a floor the owner didn't set sits past its analyst's widest stop, or no floor of its own can still sell", read: (r) => str(obj(obj(r.resolved)?.floorRisk)?.line) },
  { key: "triggers", from: "row", atRow: "each of its own as its sentence with its id, no reason; an inherited rule only when it fired, the rest said once above the rows", what: "Every trigger as its sentence, with a price line's dollars today and how far the price is from it: the stock's own with their ids and the reason each was written, then the ones it inherits", when: ALWAYS, read: (r, d) => triggerLines(r, d) },
  { key: "proposal_waiting", from: "row", atRow: "its reason by its first sentence", what: "A trade on it that waits for the owner: when and at what price it was proposed, the move and the dollars since, on a sale the first sale proposed since the last buy, the trigger that made it, its order, the trading days it has left, the last close against the line it fired on, its limit and a buy's floor, and its reason", when: "one waits", read: (r, d) => proposalLine(r, d) },
  { key: "waiting_elsewhere", from: "row", what: "A trade on the ticker that waits for the owner under another thesis: whose, what, its size against the account, when and at what price it was proposed, the move since, a buy's floor", when: "one waits", read: (r) => waitingElsewhereLine(r) },
  { key: "playbook_checks", from: "full", what: "What its playbook checks, and on a watch the triggers that come with the buy", when: "its playbook is named", read: (r) => playbookLines(r) },
  { key: "setup", from: "full", what: "Its playbook's name", when: "its playbook has no checks to list", read: (r) => (playbookLines(r).length ? null : setupLine(r)) },
  { key: "buyBlockedByFull", from: "row", what: "Its buy can't go through: its analyst holds its limit of stocks", when: "it is watched, its buy fired and its analyst is full", read: (r) => r.buyBlockedByFull },
  { key: "heldThroughFloor", from: "row", what: "The owner declined its sale or let it lapse: how often, their words, the low since", when: "it is held, that happened in the last 7 days and the price is still past the floor", read: (r) => r.heldThroughFloor },
  { key: "repeat", from: "row", what: "That the same trigger has fired again with nothing changed since", when: "it has", read: (r) => str(obj(r.needsAction)?.repeatLine) },
  { key: "catalyst", from: "row", what: "Its event date", when: "its thesis has one, or its playbook needs one and it is missing", read: (r) => { const d = date(r.catalystDate); return d ? isoDay(d) : catalystDateMissing(r) ? "date missing" : null; } },
  { key: "last_report", from: "row", what: "Its last report: what the company reported against the estimates, and how the report day (the first session that traded it) went: its move against the S&P's, its volume against normal, its low, middle and high", when: "it reported in the last 10 trading days", read: (r) => str(r.lastReport) },
  { key: "chart", from: "row", what: "This morning's averages (the 50-day's direction), range, how far the price is from the 52-week high, RSI, the ATR in dollars and as a % of the price, strength against the S&P and volume", when: ALWAYS, read: (r) => chartLine(r) },
  { key: "belief", from: "row", atRow: "its first sentence", what: "The belief", when: ALWAYS, read: (r, d) => sentenceAtRow(r.coreBelief, d) },
  { key: "opinion", from: "row", atRow: "its first paragraph, the summary", what: "The analyst's full view of the stock at today's price; its first paragraph is the summary", when: ALWAYS, read: (r, d) => paragraphAtRow(r.outlookReason, d) },
  { key: "research", from: "row", what: "When the research was written and at what price", when: ALWAYS, read: (r) => researchLine(r) },
  { key: "kpis", from: "row", what: "The KPIs: what tells us the belief is right, each with the reading that says on track, the reading that says wrong, and when it is read", when: ALWAYS, read: (r) => strings(r.kpis) },
  { key: "conviction_rationale", from: "row", atRow: "its first sentence", what: "Why the conviction is what it is", when: ALWAYS, read: (r, d) => sentenceAtRow(r.convictionRationale, d) },
  { key: "bull_case", from: "full", what: "The bull case", when: ALWAYS, read: (r) => bullets(r.bullCase) },
  { key: "bear_case", from: "full", what: "The bear case", when: ALWAYS, read: (r) => bullets(r.bearCase) },
  { key: "supersededBy", from: "full", what: "The newer thesis that replaced it", when: "one did", read: (r) => obj(r.resolved)?.supersededBy },
  { key: "paper_record", from: "full", what: "Its record on paper: days held, the gain, the reviews", when: "it was promoted to live", read: (r) => paperRecord(r) },
  { key: "said", from: "row", atRow: "since the last look: its analyst's newest review and every line since, however many, 3 of the owner's notes from the 45 days, and the owner's last answer on a trade whatever its date", what: "Its Activity from the last 45 days: the last 3 reviews, 3 news notes, 3 of the owner's notes; and the owner's last answer on a trade (an approval or a decline, with words or none) whatever its date", when: ALWAYS, read: (r) => str(r.context) },
  { key: "street", from: "row", what: "Wall Street's ratings, target range and EPS consensus", when: ALWAYS, read: (r) => streetLine(r) },
  { key: "history", from: "full", what: "The newest lines of the raw Activity log, each its time and what changed, newest first", when: ALWAYS, read: (r) => historyLines(r.history) },
];

const empty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** One stock's row as the model reads it at a depth (`full` when unsaid): every field of ROW_FIELDS at that depth that has something to say. */
export function rowForModel(row: Row, ask: RowAsk = {}): Row {
  const depth: Depth = ask.depth === "row" ? "row" : "full";
  const out: Row = {};
  for (const f of ROW_FIELDS) {
    if (depth === "row" && f.from === "full") continue;
    const v = f.read(row, depth);
    if (!empty(v)) out[f.key] = v;
  }
  return out;
}
