/**
 * row-for-model.ts — one stock's row as an agent reads it.
 *
 * Every stock is a line of the stock table (lib/agent/stock-table.ts). A
 * stock in a situation, and any stock an agent opens by ticker, is also a
 * row: the same row whatever the situation and whoever reads it. ROW_FIELDS
 * is the whole of it, one line per field: its name, what it is, when it is
 * included, and how its value is read off the saved row. A field with
 * nothing to say is left off. To stop sending a field, delete its line.
 *
 * A field is included always, or when the stock has it (a fact about the
 * stock, never its situation), or only when the read asks for it (the long
 * research, the raw history). The situations page prints this table
 * (lib/docs/situations-library.ts), so the page and the code can't differ.
 *
 * The screen's source citations (`[STRUCTURED:…]`, `[WEB:…]`) are stripped
 * from every text here. Pure: a saved row or a recorded one builds the same way.
 */
import { situationSaid, type SituationCode } from "@/lib/agent/situations";
import { stripCitationTags } from "@/lib/thesis/clean-text";
import { writtenNote } from "@/lib/agent/triggers/note";
import { streetLine } from "@/lib/market-data/street-consensus";
import { lineWords, type LineState } from "@/lib/agent/triggers/distance";
import { expectedByWords, expectedToWords, getSetup, NO_PLAYBOOK_RESEARCH_AGE_DAYS, NO_SETUP_FITS } from "@/lib/agent/knowledge/setups";
import { tradingDaysBetween } from "@/lib/market-hours";
import { waitingTradeWords, waitingVerb } from "@/lib/proposals/waiting-words";
import { closeAgainstWords } from "@/lib/proposals/card-close";
import { daysLeftWords } from "@/lib/proposals/card-life";
import { asFiredLine } from "@/lib/proposals/staged";
import { shortIds } from "@/lib/agent/triggers/short-id";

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
/** The holding's analyst's most in one stock (expert review F4): the position line says how far over it the owner's size is. A recorded case read before it has none, and its line leaves it off. */
export const SIZE_FACTS = ["mostInOne"] as const;

type Row = Record<string, unknown>;

/** What a read may ask for beyond the row: the long research, and the raw Activity log. */
export interface RowAsk {
  research?: boolean;
  history?: boolean;
  /**
   * One analyst's whole list (the morning run's read), not stocks asked for
   * by name: the company is left to a read by ticker, and the rules every
   * stock inherits that haven't fired are said once above the rows.
   */
  list?: boolean;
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

/**
 * " (its playbook looks again after 14)": the age the row's research is read against (classifyResearchAge), and whose
 * number it is. A stock we don't own is capped below a slower playbook's.
 */
function lookAgainWords(row: Row): string {
  const t = num(obj(row.researchAge)?.thresholdDays);
  if (t == null) return "";
  const setupId = str(row.setupId);
  const playbook = setupId ? getSetup(setupId) : undefined;
  if (t < (playbook?.researchAgeDays ?? NO_PLAYBOOK_RESEARCH_AGE_DAYS)) return ` (a stock we don't own looks again after ${t})`;
  return playbook ? ` (its playbook looks again after ${t})` : ` (with no playbook, it looks again after ${t})`;
}

/** When the research was written and at what price, and when its playbook looks again; how to get the whole thing. */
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
    line = `Written ${w.on} at ${money(w.price!)}${num(w.daysAgo) != null ? `, ${ago(w.daysAgo!)}${lookAgainWords(row)}` : ""}${updated && updated > w.on ? `, edited ${updated}` : ""}.`;
  } else if (updated && !noClaim) {
    line = `Written ${updated}${priceThen != null ? ` at ${money(priceThen)}` : ""}${age != null ? `, ${ago(age)}${lookAgainWords(row)}` : ""}.`;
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

function triggerLines(row: Row, ask: RowAsk = {}): string[] {
  const note = (t: TriggerLine) => {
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
    // On one analyst's list, a rule every stock inherits that hasn't fired is said once above the rows.
    if (ask.list && !fired) return [];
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

/** The rules every stock of one status inherits and that haven't fired, by sentence, once: the list says them above its rows. */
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
    // Over the analyst's most in one stock: the owner's size (bought before the setting, or by hand). The setting limits
    // only an agent's own buys and adds; the size is a fact the agent weighs, never a limit it enforces (F4, g-over-most-in-one).
    const most = num(row.mostInOne);
    if (most != null && worth > most) parts.push(`${money0(worth - most)} over this analyst's ${money0(most)} most in one stock, the owner's size; the setting limits only an agent's own buys and adds`);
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
function proposalLine(row: Row): string | null {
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
      return parts.join("; ") + (why ? `. Its reason: ${stripSourceTags(why)}` : "");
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
    return s?.expectation ? `Its playbook expects ${expectedToWords(s.expectation.to)} ${expectedByWords(s.expectation.by)}; it has no buy line to measure from.` : null;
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
      : `its playbook expects ${setup?.expectation ? expectedToWords(setup.expectation.to) : "a move"} ${by}, and the chart had none above the buy`;
  const wrong = floor != null ? `; wrong under ${money(floor)}` : "";
  if (row.status === "HOLDING") {
    const pos = obj(row.position);
    const paid = num(pos?.avgCost) ?? from;
    const opened = date(pos?.openedAt);
    let line = `Bought${opened ? ` ${shortDate(opened)}` : ""} at ${money(paid)}${setup ? ` on ${setup.name}` : ""}, ${target(paid)}${wrong}.`;
    if (price != null && paid > 0) {
      const gain = ((price - paid) / paid) * 100;
      const share = to != null && to > paid ? `, ${Math.round(((price - paid) / (to - paid)) * 100)}% of the move` : "";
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
  return id ? (getSetup(id)?.name ?? id) : "no playbook";
}

/** "outlook bullish" on the stock's line, or that a stock with a view has not been rated yet; nothing on a stock with no view. */
function outlookWord(row: Row): string | null {
  if (row.direction !== "LONG" && row.direction !== "SHORT") return null;
  const outlook = str(row.outlook);
  return outlook ? `outlook ${outlook.toLowerCase()}` : "outlook not rated yet";
}

/** A dated-event stock with no date: nothing to schedule around (step 12, part 3). */
const catalystDateMissing = (row: Row) => row.setupId === "PRE_CATALYST" && date(row.catalystDate) == null;

function setupLine(row: Row): string | null {
  const s = obj(row.setup) as { id?: string; name?: string; failureSigns?: string[] } | null;
  if (!s) return null;
  const parts = [`${s.name ?? s.id ?? ""}.`];
  if (s.failureSigns?.length) parts.push(`Failure looks like: ${s.failureSigns.join("; ")}.`);
  return parts.join(" ");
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
  /** When it is included: always, a fact about the stock, or what the read asked for. */
  when: string;
  /** Set on a field that comes only when the read asks for it. */
  ask?: "research" | "history";
  /** Left off one analyst's list (`RowAsk.list`); on a read by name. */
  offList?: true;
  read: (row: Row, ask: RowAsk) => unknown;
}

const ALWAYS = "always";
const text = (v: unknown) => (str(v) ? stripSourceTags(v as string) : null);
const livePrice = (row: Row) => num(obj(row.price)?.current) ?? num(obj(row.resolved)?.currentPrice);
const bullets = (v: unknown) => strings(list<{ text?: unknown }>(obj(v)?.bullets).map((b) => b?.text));
const playbookLines = (row: Row) => strings(obj(row.setup)?.lines);

/**
 * The row, field by field, in reading order: who it is (the company under
 * the stock line on a read by name); the numbers (the
 * price, the position and its floor, the triggers with where each line is
 * today, a trade waiting, the chart); then the case (the belief, the opinion
 * beside when and at what price it was written, the KPIs, the conviction);
 * then its Activity and Wall Street's view.
 */
export const ROW_FIELDS: readonly RowField[] = [
  { key: "stock", what: "The ticker, held or watch, the direction, the playbook by name (or that it has none), the outlook and conviction", when: ALWAYS, read: (r) => [String(r.ticker), stance(r.status), str(r.direction)?.toLowerCase() ?? "no view", playbookName(r), outlookWord(r), str(r.conviction) ? `conviction ${r.conviction}` : null].filter(Boolean).join(" · ") },
  { key: "company", what: "What the company sells, to whom and how it makes money", when: "the read names the stock (by ticker or id) or asks for the research; one analyst's list leaves it off", offList: true, read: (r) => text(r.company) },
  { key: "id", what: "The thesis id a note or a trade names", when: ALWAYS, read: (r) => r.id },
  { key: "analyst", what: "The analyst that covers it", when: "the read covers more than one analyst", read: (r) => str(r.analyst) },
  { key: "situations", what: "Each situation it is in, as its tag: the decision on the table, then why", when: "it is in one", read: (r) => list<SituationCode>(r.situations).map((c) => str(obj(r.situationText)?.[c]) ?? situationSaid(c)) },
  { key: "price", what: "The price, the day's move and when it printed", when: ALWAYS, read: (r) => priceLine(r) },
  { key: "watched", what: "When we started watching it, the price then, and the move since", when: "it is watched", read: (r) => watchedLine(r, livePrice(r)) },
  { key: "position", what: "The shares, what we paid, the gain, what it is worth and its share of the account, how far it is over its analyst's most in one stock when it is, when it was bought, and the high since with how far under it the price is", when: "it is held", read: (r) => positionLine(r, livePrice(r)) },
  { key: "floor", what: "The floor: its price today, who set it, how far the price is from it, and what the position loses or keeps from cost at it, against the account", when: "it is held", read: (r) => floorLine(r) },
  { key: "expectation", what: "What the buy expected from its playbook: where to, in about how many trading days, and wrong under the floor; on a holding how far along it is, on a watch the room above against the risk below at today's price", when: "its playbook names an expectation", read: (r) => expectationLine(r) },
  { key: "floor_risk", what: "How far under what we paid a floor the owner didn't set sits, past the analyst's widest stop and the price that limit puts it at, or that no working floor is left and all of it is at risk; and the structure between it and the price", when: "it is held and a floor the owner didn't set sits past its analyst's widest stop, or no floor of its own can still sell", read: (r) => str(obj(obj(r.resolved)?.floorRisk)?.line) },
  { key: "triggers", what: "Every trigger as its sentence, with a price line's dollars today and how far the price is from it: the stock's own with their ids, then the ones it inherits (on one analyst's list, an inherited rule that hasn't fired is said once above the rows)", when: ALWAYS, read: (r, a) => triggerLines(r, a) },
  { key: "proposal_waiting", what: "A trade on it that waits for the owner: when and at what price it was proposed, the move and the dollars since, on a sale the first sale proposed since the last buy, the trigger that made it, its order, the trading days it has left, the last close against the line it fired on, its limit and a buy's floor, and its reason", when: "one waits", read: (r) => proposalLine(r) },
  { key: "waiting_elsewhere", what: "A trade on the ticker that waits for the owner under another thesis: whose, what, its size against the account, when and at what price it was proposed, the move since, a buy's floor", when: "one waits", read: (r) => waitingElsewhereLine(r) },
  { key: "playbook_checks", what: "What its playbook checks, and on a watch the triggers that come with the buy", when: "its playbook is named", read: (r) => playbookLines(r) },
  { key: "setup", what: "Its playbook's name and failure signs, in one line", when: "its playbook has no checks to list", read: (r) => (playbookLines(r).length ? null : setupLine(r)) },
  { key: "buyBlockedByFull", what: "Its buy can't go through: its analyst holds its limit of stocks", when: "it is watched, its buy fired and its analyst is full", read: (r) => r.buyBlockedByFull },
  { key: "heldThroughFloor", what: "The owner declined its sale or let it lapse: how often, their words, the low since", when: "it is held, that happened in the last 7 days and the price is still past the floor", read: (r) => r.heldThroughFloor },
  { key: "repeat", what: "That the same trigger has fired again with nothing changed since", when: "it has", read: (r) => str(obj(r.needsAction)?.repeatLine) },
  { key: "catalyst", what: "Its event date", when: "its thesis has one, or its playbook needs one and it is missing", read: (r) => { const d = date(r.catalystDate); return d ? isoDay(d) : catalystDateMissing(r) ? "date missing" : null; } },
  { key: "last_report", what: "Its last report: what the company reported against the estimates, and how the report day (the first session that traded it) went: its move against the S&P's, its volume against normal, its low, middle and high", when: "it reported in the last 10 trading days", read: (r) => str(r.lastReport) },
  { key: "chart", what: "This morning's averages (the 50-day's direction), range, how far the price is from the 52-week high, RSI, the ATR in dollars and as a % of the price, strength against the S&P and volume", when: ALWAYS, read: (r) => chartLine(r) },
  { key: "belief", what: "The belief", when: ALWAYS, read: (r) => text(r.coreBelief) },
  { key: "opinion", what: "The analyst's full view of the stock at today's price; its first paragraph is the summary", when: ALWAYS, read: (r) => text(r.outlookReason) },
  { key: "research", what: "When the research was written and at what price", when: ALWAYS, read: (r) => researchLine(r) },
  { key: "kpis", what: "The KPIs: what tells us the belief is right, each with the reading that says on track, the reading that says wrong, and when it is read", when: ALWAYS, read: (r) => strings(r.kpis) },
  { key: "conviction_rationale", what: "Why the conviction is what it is", when: ALWAYS, read: (r) => text(r.convictionRationale) },
  { key: "bull_case", what: "The bull case", when: "the read asks for the research", ask: "research", read: (r) => bullets(r.bullCase) },
  { key: "bear_case", what: "The bear case", when: "the read asks for the research", ask: "research", read: (r) => bullets(r.bearCase) },
  { key: "supersededBy", what: "The newer thesis that replaced it", when: "one did", read: (r) => obj(r.resolved)?.supersededBy },
  { key: "paper_record", what: "Its record on paper: days held, the gain, the reviews", when: "it was promoted to live", read: (r) => paperRecord(r) },
  { key: "said", what: "Its Activity: the last 3 reviews, 3 news notes, 3 of the owner's notes and the owner's last decline, from the last 45 days", when: ALWAYS, read: (r) => str(r.context) },
  { key: "street", what: "Wall Street's ratings, target range and EPS consensus", when: ALWAYS, read: (r) => streetLine(r) },
  { key: "history", what: "The raw Activity log", when: "the read asks for the history", ask: "history", read: (r) => list(r.history) },
];

const empty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

/** One stock's row as the model reads it: every field of ROW_FIELDS that has something to say. */
export function rowForModel(row: Row, ask: RowAsk = {}): Row {
  const out: Row = {};
  for (const f of ROW_FIELDS) {
    if (f.ask && !ask[f.ask]) continue;
    if (f.offList && ask.list && !ask.research) continue;
    const v = f.read(row, ask);
    if (!empty(v)) out[f.key] = v;
  }
  return out;
}
