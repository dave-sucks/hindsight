/**
 * A saved case's recorded conversation, and the book in its first message, in
 * the words today's tools write (expert review F3, gap g-case-recorded-turns).
 * The cases replay a run's turns as they were recorded, and the oldest were
 * recorded before changes no replay path rewrites:
 *
 * - update_thesis left every agent on 2026-11-18. A recorded call to it, on
 *   another stock earlier in the run, is what it did in today's tools:
 *   edit_triggers for its trigger changes, write_note for its words, and
 *   watch_again or stop_watching for a change of status, each with the reply
 *   today's tool gives. A call that was refused did nothing, so it is left
 *   out. A change today's tools have no way to make (a watch's stop or
 *   target, a line the old save added by itself) is left out of the call.
 * - A recorded get_portfolio_context reply keeps the fields today's has and
 *   says its risk and market lines as today's do (no cap, no size advice).
 * - A recorded list_proposals reply (get_trades today) has proposals that are today's facts, its lines
 *   written by today's tool: one read before Dec 10 kept no price then and no
 *   S&P, and its price now was the live price at its read.
 * - A situation is named by today's catalog: a renamed one by its new code
 *   (PROTECTIVE_SALE is SALE_FIRED), a retired one (PLAN_PROBLEM) left out.
 *   On a recorded read the row builder names the rest; in the book a run was
 *   sent on its day, each is its tag and its guidance is keyed by its name,
 *   as today's row builder writes them (row-for-model.ts).
 *
 * Nothing the case scores moves: the decision is the model's next turn, and
 * every call it makes is graded as before (./old-shape.ts). Pure.
 */
import type { ModelMessage } from "ai";
import { SITUATIONS, situationSaid, type SituationCode } from "@/lib/agent/situations";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { conditionsOf, sentenceOf } from "@/lib/agent/triggers/condition";
import { describeTrigger, nameOf } from "@/lib/agent/triggers/ops";
import { onFireMeans } from "@/lib/agent/triggers/fire-mode";
import { shortIds } from "@/lib/agent/triggers/short-id";
import type { Trigger } from "@/lib/agent/triggers/types";
import { heatLine } from "@/lib/agent/portfolio-risk";
import { computeRegime } from "@/lib/agent/regime";
import { FIX_THESE_FIELDS, PASS_TAKES_NO_LOOK } from "@/lib/agent/thesis-research/decision";
import { claimNow } from "@/lib/replay/rated";
import { isProposalFacts, type ProposalFacts } from "@/lib/agent/proposal-line";

type Part = { type: string; toolName?: string; toolCallId?: string; input?: unknown; output?: unknown } & Record<string, unknown>;
type Row = Record<string, unknown>;
const obj = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

// ── Situations ──────────────────────────────────────────────────────────

/** A situation renamed since a case was recorded, by its new code (#1155; EARNINGS is today's report, expert review F3). */
const RENAMED: Readonly<Record<string, SituationCode>> = { PROTECTIVE_SALE: "SALE_FIRED", BUY_ARRIVES: "BUY_FIRED", ADD_OR_WINNER: "ADD_FIRED", EARNINGS: "REPORT" };

/** Today's code for a recorded one; null for one that is gone. */
export function situationToday(code: unknown): SituationCode | null {
  if (typeof code !== "string") return null;
  if (code in SITUATIONS) return code as SituationCode;
  return RENAMED[code] ?? null;
}

/** The decision today's tag opens with, by the verb an old tag's trigger sentence opened with (lib/agent/situations.ts, triggerTag). */
const DECISION_OF_VERB: Readonly<Record<string, string>> = { Sell: "Possible sell", Trim: "Possible trim", Buy: "Possible buy", Add: "Possible add", Review: "Review" };

/**
 * A situation's tag as today's row prints it ("Possible sell · below $804"), from the one a run was shown on its day:
 * Nov 19–24 printed the situation's old name and its trigger's sentence ("sale signal: Sell if below $804"), or the name
 * alone ("sale signal"), which is today's name. A tag already in today's form is kept.
 */
export function tagToday(code: SituationCode, tag: string): string {
  if (tag.includes(" · ")) return tag;
  const at = tag.indexOf(": ");
  if (at < 0) return /^[a-z][a-z ]*$/.test(tag) ? situationSaid(code) : tag;
  const said = tag.slice(at + 2);
  const m = said.match(/^(Sell|Trim|Buy|Add|Review)( \d+%)?(?: if)? (.+)$/);
  return m ? `${DECISION_OF_VERB[m[1]]}${m[2] ?? ""} · ${m[3]}` : `${situationSaid(code)} · ${said}`;
}

/** A recorded raw row (a get_theses result before its model hook, a trigger case's saved row): its situations, and their texts, by today's codes. */
export function rowToday(r: Row): Row {
  if (!Array.isArray(r.situations)) return r;
  const codes = (r.situations as unknown[]).flatMap((c) => situationToday(c) ?? []);
  const texts = obj(r.situationText);
  const situationText = texts
    ? Object.fromEntries(Object.entries(texts).flatMap(([c, t]) => (situationToday(c) ? [[situationToday(c)!, typeof t === "string" ? tagToday(situationToday(c)!, t) : t]] : [])))
    : undefined;
  return { ...r, situations: codes, ...(situationText ? { situationText } : {}) };
}

const ROW_LISTS = ["theses", "quiet_theses", "sold_to_review"];

/** A recorded get_theses result's data, its rows' situations by today's codes. */
export function getThesesDataToday(data: Row): Row {
  const lists = ROW_LISTS.filter((k) => Array.isArray(data[k]));
  if (!lists.length) return data;
  return { ...data, ...Object.fromEntries(lists.map((k) => [k, (data[k] as Row[]).map(rowToday)])) };
}

/** A situation as a run was shown it on its day ("CODE: tag", "CODE (tag)" or "CODE"), as today's row builder shows it; null when it is gone. */
function shownSituationToday(entry: unknown): string | null {
  if (typeof entry !== "string") return null;
  const m = entry.match(/^([A-Z][A-Z_]+)(?:: (.+)| \((.+)\))?$/);
  if (!m) return entry;
  const code = situationToday(m[1]);
  if (!code) return null;
  const tag = m[2] ?? m[3];
  return tag ? tagToday(code, tag) : situationSaid(code);
}

/** Every row and guidance list in a block a run was shown, in today's words. */
function shownToday(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(shownToday);
  const o = obj(v);
  if (!o) return v;
  const out: Row = {};
  for (const [k, x] of Object.entries(o)) {
    if (k === "situations" && Array.isArray(x)) out[k] = x.flatMap((e) => shownSituationToday(e) ?? []);
    else if (k === "guidance" && obj(x))
      out[k] = Object.fromEntries(
        Object.entries(obj(x)!).flatMap(([c, t]) => {
          const code = situationToday(c);
          return code ? [[situationSaid(code), t]] : c in SITUATIONS || !/^[A-Z][A-Z_]+$/.test(c) ? [[c, t]] : [];
        }),
      );
    else out[k] = shownToday(x);
  }
  return out;
}

/**
 * A fact a run was sent on its day (the book, the stock's row, a Writer's data block), in today's words: each JSON
 * block in it, on one line or across many, is read and written again in the same layout with its situations as
 * today's tags. Everything else is as sent.
 */
export function sentFactToday(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  const lead = (l: string) => l.match(/^\s*/)![0];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    let block: { end: number; text: string } | null = null;
    if (t.startsWith("{") || t.startsWith("[")) {
      // The shortest run of lines from here that reads as JSON.
      for (let j = i; j < lines.length && !block; j++) {
        const end = lines[j].trimEnd();
        if (!end.endsWith("}") && !end.endsWith("]")) continue;
        let v: unknown;
        try {
          v = JSON.parse(lines.slice(i, j + 1).join("\n"));
        } catch {
          continue;
        }
        const now = shownToday(v);
        if (JSON.stringify(now) === JSON.stringify(v)) break;
        const indent = j > i ? lead(lines[i + 1]).length - lead(lines[i]).length || 2 : undefined;
        block = { end: j, text: JSON.stringify(now, null, indent).split("\n").map((l) => lead(lines[i]) + l).join("\n") };
      }
    }
    if (block) {
      out.push(block.text);
      i = block.end;
    } else out.push(lines[i]);
  }
  return out.join("\n");
}

/** The facts a run was sent on its day, each in today's words. */
export function sentFactsToday<T extends Record<string, unknown>>(facts: T): T {
  return Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, typeof v === "string" ? sentFactToday(v) : v])) as T;
}

// ── update_thesis, in today's tools ──────────────────────────────────────

/** An old price trigger's condition in today's shape; null for anything else. */
const OLD_PRICE: Readonly<Record<string, "above" | "below">> = { PRICE_ABOVE: "above", PRICE_BELOW: "below" };
function triggerToday(raw: unknown): Trigger | null {
  const r = obj(raw);
  const p = obj(r?.predicate);
  if (!r || !p) return null;
  const is = typeof p.kind === "string" ? OLD_PRICE[p.kind] : undefined;
  const predicate = is && typeof p.level === "number" ? { watch: "price", is, value: p.level, ...(p.basis === "close" ? { settings: { close: true } } : {}) } : "watch" in p || "match" in p ? p : null;
  if (!predicate) return null;
  return (parseTriggersResilient([{ ...r, predicate }]).triggers[0] as Trigger | undefined) ?? null;
}

/** Each trigger a recorded read showed, by id, with its stock's direction. */
function recordedTriggers(messages: ModelMessage[]): Map<string, { trigger: Trigger; thesisId: string; direction: string | null; status: string | null }> {
  const out = new Map<string, { trigger: Trigger; thesisId: string; direction: string | null; status: string | null }>();
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const p of m.content as Part[]) {
      if (p.type !== "tool-result" || p.toolName !== "get_theses") continue;
      const data = obj(obj(obj(p.output)?.value)?.data);
      for (const k of ROW_LISTS) {
        for (const row of Array.isArray(data?.[k]) ? (data![k] as Row[]) : []) {
          const id = str(row.id) ?? str(row.thesisId);
          for (const raw of Array.isArray(row.triggers) ? row.triggers : []) {
            const t = triggerToday(raw);
            if (t && id) out.set(t.id, { trigger: t, thesisId: id, direction: str(row.direction), status: str(row.status) });
          }
        }
      }
    }
  }
  return out;
}

const withValue = (t: Trigger, value: number): Trigger => {
  const cs = conditionsOf(t.predicate);
  return cs.length === 1 ? ({ ...t, predicate: { ...cs[0], value } } as Trigger) : t;
};

type Op = { op: string; id: string; ok?: boolean; text?: string };
interface Translated {
  calls: Part[];
  results: Part[];
}

const reply = (toolName: string, toolCallId: string, value: Row): Part => ({ type: "tool-result", toolCallId, toolName, output: { type: "json", value } });
const call = (toolName: string, toolCallId: string, input: Row): Part => ({ type: "tool-call", toolCallId, toolName, input });

/** One recorded update_thesis call and its result, as today's tools would have made and answered it. */
function updateToday(c: Part, r: Part | undefined, known: ReturnType<typeof recordedTriggers>, chat: boolean): Translated {
  const a = obj(c.input) ?? {};
  const value = obj(obj(r?.output)?.value);
  const data = obj(value?.data);
  // A refused call did nothing.
  if (!data || data.ok === false) return { calls: [], results: [] };
  const thesisId = String(a.thesis_id ?? data.thesis_id ?? "");
  const ticker = str(obj(data.card)?.ticker) ?? str(value?.summary)?.match(/^Updated \$?([A-Z.]+)/)?.[1] ?? "the stock";
  const direction = str(obj(data.card)?.direction);
  const note = str(a.rationale);
  const id0 = String(c.toolCallId ?? "call");
  const calls: Part[] = [];
  const results: Part[] = [];

  // Its trigger changes, each once, as edit_triggers takes and says them.
  const items = (k: string) => (Array.isArray(a[k]) ? (a[k] as Row[]) : []);
  const ops = (Array.isArray(data.trigger_ops) ? (data.trigger_ops as Op[]) : []).filter((o) => o.ok);
  const stockIds = [...known.values()].filter((k) => k.thesisId === thesisId).map((k) => k.trigger.id);
  const short = shortIds([...stockIds, ...ops.map((o) => o.id)]);
  const add: Row[] = [];
  const edit = new Map<string, Row>();
  const remove: Row[] = [];
  const said: Array<{ op: string; id: string; ok: true; text: string; saved?: string }> = [];
  const why = (o: Op, target: Trigger | null) =>
    str(items("edit_triggers").find((e) => e.id === o.id)?.rationale) ??
    (target?.action === "EXIT" ? str(a.stop_basis) : /^Target/.test(o.text ?? "") ? str(a.target_basis) : null) ??
    note?.split(/(?<=\.)\s/)[0] ??
    "As my note says.";
  // A watch's stop or target ("Sell if" on a stock we don't hold): today's tools neither make nor change one.
  const watchSale = (k: { trigger: Trigger; status: string | null } | undefined) => k?.status === "WATCHING" && (k.trigger.action === "EXIT" || k.trigger.action === "TRIM");
  const savedLine = (t: Trigger) => `${describeTrigger(t)} · when it fires: ${onFireMeans(t)} — ${t.rationale}`;
  for (const o of ops) {
    if (o.op === "add") {
      const t = triggerToday(items("add_triggers").find((x) => x.id === o.id));
      if (!t) continue; // One the old save added by itself, or a watch's stop or target: today's tools make neither.
      add.push({ condition: t.predicate, action: t.action, reason: t.rationale });
      said.push({ op: "add", id: short.get(t.id) ?? t.id, ok: true, text: `Added: ${sentenceOf(t)}`, saved: savedLine(t) });
    } else if (o.op === "edit") {
      const target = known.get(o.id)?.trigger ?? null;
      if (!target || edit.has(o.id) || watchSale(known.get(o.id))) continue;
      const level = items("edit_triggers").find((e) => e.id === o.id)?.level;
      const moved = typeof level === "number" ? level : Number(o.text?.match(/→ \$([\d,.]+)/)?.[1]?.replace(/,/g, "") ?? NaN);
      const id = short.get(o.id) ?? o.id;
      if (Number.isFinite(moved)) {
        const reason = why(o, target);
        edit.set(o.id, { id, value: moved, reason });
        said.push({ op: "edit", id, ok: true, text: `${sentenceOf(target)} → ${sentenceOf(withValue(target, moved))}`, saved: savedLine({ ...withValue(target, moved), rationale: reason }) });
      } else {
        const reason = why(o, target);
        edit.set(o.id, { id, reason });
        said.push({ op: "edit", id, ok: true, text: `${nameOf(target, direction)}: wording updated`, saved: savedLine({ ...target, rationale: reason }) });
      }
    } else if (o.op === "remove") {
      const target = known.get(o.id)?.trigger ?? null;
      if (!target || watchSale(known.get(o.id))) continue;
      const id = short.get(o.id) ?? o.id;
      remove.push({ id, reason: note?.split(/(?<=\.)\s/)[0] ?? "As my note says." });
      said.push({ op: "remove", id, ok: true, text: `Removed: ${sentenceOf(target)}` });
    }
  }
  if (said.length) {
    const id = `${id0}-triggers`;
    calls.push(call("edit_triggers", id, { thesis_id: thesisId, ...(add.length ? { add } : {}), ...(edit.size ? { edit: [...edit.values()] } : {}), ...(remove.length ? { remove } : {}) }));
    results.push(
      reply("edit_triggers", id, {
        ok: true,
        ui: "thesis-card",
        progressLabel: "Editing triggers",
        summary: `Updated ${ticker}: ${said.map((s) => s.text).join(", ")}`,
        data: { ok: true, thesis_id: thesisId, type: "UPDATED", changed_fields: ["triggerOps"], trigger_ops: said },
        sources: [],
      }),
    );
  }

  // A watch that ends takes its note as its reason; a stock back on watch, or any other save, has its note.
  const status = str(a.change_status);
  const ends = status != null && ["ARCHIVED", "INVALIDATED", "RETIRED"].includes(status);
  if (ends) {
    const id = `${id0}-status`;
    calls.push(call("stop_watching", id, { thesis_id: thesisId, reason: note ?? "" }));
    results.push(reply("stop_watching", id, { ok: true, ui: "thesis-card", progressLabel: "Stopping the watch", summary: str(value?.summary) ?? `Updated ${ticker}`, data: { ok: true, thesis_id: thesisId, type: "STATUS_CHANGED", changed_fields: ["status"] }, sources: [] }));
    return { calls, results };
  }
  if (note) {
    const id = `${id0}-note`;
    calls.push(call("write_note", id, { thesis_id: thesisId, note }));
    results.push(
      chat
        ? reply("write_note", id, { ok: true, ui: "tool-ui", progressLabel: "Writing a note", summary: `Note written on $${ticker}.`, data: { items: [{ kind: "ticker", ticker, text: note.slice(0, 140) }] }, sources: [] })
        : reply("write_note", id, { ok: true, ui: "thesis-card", progressLabel: "Writing a note", summary: `Updated ${ticker} thesis`, data: { ok: true, thesis_id: thesisId, type: "UPDATED", changed_fields: [], trigger_ops: [] }, sources: [] }),
    );
  }
  if (status === "WATCHING") {
    const id = `${id0}-status`;
    calls.push(call("watch_again", id, { thesis_id: thesisId }));
    results.push(reply("watch_again", id, { ok: true, ui: "thesis-card", progressLabel: "Watching it again", summary: str(value?.summary) ?? `Updated ${ticker}`, data: { ok: true, thesis_id: thesisId, type: "STATUS_CHANGED", changed_fields: ["status"] }, sources: [] }));
  }
  return { calls, results };
}

// ── get_portfolio_context, as today's says it ─────────────────────────────

const POSITION_KEYS = ["positionId", "symbol", "analyst", "direction", "qty", "initialQty", "avgCost", "currentPrice", "value", "sharePct", "dayMovePct", "dayPnl", "unrealizedPnl", "unrealizedPnlPct", "daysHeld", "exitStrategy", "trailPct", "peakPrice", "distanceFromPeak", "priceAsOf", "priceWarning", "thesisId"];
const CAPITAL_KEYS = ["pricesAt", "totalEquity", "cash", "dayChange", "lifetime", "buyingPower", "deployedCapital", "deployedPct", "openPositionCount", "maxPositions", "slotsRemaining"];
const pick = (o: Row, keys: string[]) => Object.fromEntries(keys.flatMap((k) => (o[k] !== undefined ? [[k, o[k]]] : [])));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const signed = (n: number | null) => (n == null ? "unknown" : `${n >= 0 ? "+" : ""}${n}%`);
const money = (s: string) => Number(s.replace(/[$,]/g, ""));

/** The open-risk line, as today's heatLine says it, from the line a run was given. */
function riskLineToday(line: string, equity: number | null): string | null {
  const pct = Number(line.match(/(?:lose|Open risk now:) ([\d.]+)%/)?.[1] ?? NaN);
  if (!Number.isFinite(pct) || !equity) return null;
  const top = line.match(/(?:Biggest|largest): ([^.]*(?:\.\d+[^.]*)*)\.?$/)?.[1] ?? "";
  const perName = [...top.matchAll(/([A-Z.]+) (\$[\d,]+)/g)].map((m) => ({ symbol: m[1], riskDollars: money(m[2]) }));
  return heatLine({ riskDollars: (pct / 100) * equity, riskPct: pct, perName, unstopped: [], held: [] }, equity);
}

/** The market line, as today's regime reading says it, from the SPY numbers a run was given. */
function marketLineToday(line: string): string | null {
  const n = line.match(/SPY \$([\d.]+)[^$]*50-day \(\$([\d.]+)\)[^$]*200-day \(\$([\d.]+)\)/);
  if (!n) return null;
  return computeRegime({ closes: [Number(n[1])], sma: { 50: Number(n[2]), 200: Number(n[3]) } } as never)?.line ?? null;
}

/** A recorded get_portfolio_context reply, with today's fields and lines. */
export function portfolioToday(value: Row): Row {
  const data = obj(value.data);
  if (!data) return value;
  const positions = (Array.isArray(data.positions) ? (data.positions as Row[]) : []).map((p): Row => ({
    ...pick(p, POSITION_KEYS),
    ...(p.thesisId === undefined && str(obj(p.thesis)?.id) ? { thesisId: str(obj(p.thesis)?.id) } : {}),
  }));
  const capital = obj(data.capitalSummary) ? pick(obj(data.capitalSummary)!, CAPITAL_KEYS) : null;
  const equity = num(capital?.totalEquity);
  const was = [...(Array.isArray(obj(data.book)?.lines) ? (obj(data.book)!.lines as string[]) : []), ...(Array.isArray(data.summaryLines) ? (data.summaryLines as string[]) : [])];
  const risk = was.map((l) => (/^(If every|Open risk)/.test(l) ? riskLineToday(l, equity) : null)).find(Boolean) ?? null;
  const market = was.map((l) => (/^(Regime|Market)/.test(l) ? marketLineToday(l) : null)).find(Boolean) ?? null;
  const bookLines = [...(risk ? [risk] : []), ...(market ? [market] : [])];
  const price = (p: Row) => (num(p.currentPrice) != null ? `$${num(p.currentPrice)!.toFixed(2)}` : "no price");
  const peak = (p: Row) => (num(p.distanceFromPeak) != null ? ` | ${num(p.distanceFromPeak)! >= 0 ? "+" : ""}${num(p.distanceFromPeak)}% from peak` : "");
  const day = (p: Row) => (num(p.dayMovePct) != null ? ` | day ${signed(num(p.dayMovePct))}` : "");
  const lines = positions.map(
    (p) => `${p.symbol}${str(p.analyst) ? ` (${p.analyst})` : ""} ${p.direction} ${p.qty}sh @ $${Number(p.avgCost).toFixed(2)} | now ${price(p)}${day(p)} | since bought ${signed(num(p.unrealizedPnlPct))} | ${p.daysHeld}d held${peak(p)}`,
  );
  const tickers = positions.map((p) => ({ ticker: p.symbol, tag: p.direction, summary: `${price(p)} (${signed(num(p.unrealizedPnlPct))})${day(p)} | ${p.qty}sh @ $${Number(p.avgCost).toFixed(2)} | ${p.daysHeld}d held${peak(p)}` }));
  const usd = (n: unknown) => `$${Number(n).toFixed(0)}`;
  const c = capital;
  const summary =
    (positions.length === 0 ? "No open positions" : `Portfolio: ${positions.length} open position${positions.length !== 1 ? "s" : ""}`) +
    (c
      ? [
          c.totalEquity != null ? ` | value ${usd(c.totalEquity)}${str(c.pricesAt) ? `, ${c.pricesAt}` : ""}` : "",
          obj(c.dayChange) ? ` | day ${signed(Math.round(Number(obj(c.dayChange)!.pct) * 100) / 100)}` : "",
          c.cash != null ? ` | ${usd(c.cash)} cash` : "",
          ` | ${c.deployedPct}% deployed`,
          c.buyingPower != null ? ` | ${usd(c.buyingPower)} buying power` : "",
        ].join("")
      : "") +
    (bookLines.length ? ` | ${bookLines.join(" ")}` : "");
  return {
    ...value,
    summary,
    data: { positions, capitalSummary: capital, summaryLines: [...lines, ...bookLines], tickers, book: { openRiskPct: risk ? Number(risk.match(/lose ([\d.]+)%/)?.[1]) : null, market, lines: bookLines } },
  };
}

// ── list_proposals: a reply's proposals as today's facts ─────────────────

/** A recorded list_proposals reply's proposals, as the facts today's line is written from (lib/agent/proposal-line.ts). */
export function proposalsToday(data: Row): ProposalFacts[] {
  return (Array.isArray(data.proposals) ? (data.proposals as unknown[]) : []).flatMap((raw): ProposalFacts[] => {
    if (isProposalFacts(raw)) return [raw];
    const p = obj(raw);
    if (!p || !str(p.orderId) || !str(p.symbol)) return [];
    const pos = obj(p.position) ?? {};
    const live = pos.priceIsLive === true ? num(pos.currentPrice) : null;
    return [{
      id: String(p.orderId),
      symbol: String(p.symbol).toUpperCase(),
      intent: str(p.intent),
      side: str(p.side) ?? "",
      direction: str(pos.direction),
      quantity: num(p.quantity) ?? 0,
      analyst: str(pos.analystName),
      analystId: str(pos.analystId),
      moveTo: null,
      status: str(p.status) ?? "",
      // The old read listed the approval queue: every row on it was a card.
      proposed: true,
      createdAt: str(p.proposedAt) ?? new Date(0).toISOString(),
      proposedPrice: null,
      closeBefore: null,
      now: live != null ? { price: live, close: null } : null,
      spSince: null,
      rationale: str(p.rationale),
      rejectionMessage: str(p.rejectionMessage),
      withdrawnReason: null,
      filledPrice: null,
      filledAt: null,
      expiresAt: str(p.expiresAt),
    }];
  });
}

/** A recorded list_proposals reply in today's shape. */
export function listProposalsToday(value: Row): Row {
  const data = obj(value.data);
  if (!data || !Array.isArray(data.proposals)) return value;
  return { ...value, data: { ...data, status: str(data.status) ?? "AWAITING_APPROVAL", proposals: proposalsToday(data), more: num(data.more) ?? 0 } };
}

// ── Calls to tools that still exist, in today's shapes ────────────────────

/** An argument a tool renamed since a case was recorded, by tool. */
const ARG_RENAMED: Readonly<Record<string, Record<string, string>>> = {
  place_trade: { stop_loss: "sell_if_below" },
  dispatch_thesis_research: { reason: "brief" },
  // Dec 9: a look-again is a Review, in the Writer's field and in watch_stock's; the Writer's object is three flat review_* fields (below, in callToday).
  submit_thesis: { look_again: "review" },
  watch_stock: { look_again_price: "review_price", look_again_after_next_report: "review_after_next_report", look_again_event_date: "review_event_date" },
  // Dec 10 (docs/plans/TOOLS.md PR 3): the filings' one list of companies.
  get_sec_filings: { symbol: "symbols" },
  // ER-189: every read tool's depth is `detail`.
  get_stocks: { depth: "detail" },
};
/** Arguments that became a list: a recorded one value is a list of one. */
const NOW_A_LIST: ReadonlySet<string> = new Set(["get_stocks.tickers", "get_sec_filings.symbols"]);
/** A tool merged into another since a case was recorded: its calls are the other's, with its arguments renamed and any it now needs set. */
const TOOL_MERGED: Readonly<Record<string, { into: string; args: Record<string, string>; set?: Record<string, unknown> }>> = {
  // Dec 10: a stock's reports are part of its data (docs/plans/TOOLS.md §2); ER-150: a stock's data is get_stocks in full.
  get_earnings_data: { into: "get_stocks", args: { ticker: "tickers" }, set: { detail: "full" } },
  get_stock_data: { into: "get_stocks", args: { ticker: "tickers" }, set: { detail: "full" } },
  // ER-150: the screen, the movers and the calendar are get_stocks; an argument it doesn't take is left off (keysOf).
  screen_stocks: { into: "get_stocks", args: {} },
  get_market_movers: { into: "get_stocks", args: {} },
  get_earnings_calendar: { into: "get_stocks", args: { days: "reports_within_days" } },
  // ER-150, PR 3: the trades, proposed or answered, are one read.
  list_proposals: { into: "get_trades", args: { status: "stage", analyst_id: "analyst" } },
  // Positions design, PR 4: the closed trades are get_positions' sold ones. A closed-trades read's days back has no date to become.
  read_trade_results: { into: "get_positions", args: { setup_id: "playbook" }, set: { status: "sold" } },
};

/** A part of a merged tool's call or result, under the tool it was merged into. */
function mergedToday(p: Part): Part {
  const m = TOOL_MERGED[String(p.toolName)];
  if (!m) return p;
  const input = obj(p.input);
  return {
    ...p,
    toolName: m.into,
    ...(input && p.type === "tool-call" ? { input: { ...Object.fromEntries(Object.entries(input).map(([k, v]) => [m.args[k] ?? k, v])), ...(m.set ?? {}) } } : input ? { input } : {}),
  };
}
/** A trigger's fields as edit_triggers took them before F2-1 (predicate, rationale, fireMode, level), by today's names. */
const TRIGGER_FIELD: Readonly<Record<string, string>> = { predicate: "condition", rationale: "reason", fireMode: "fire_mode", level: "value" };

/**
 * A recorded call to a tool that still exists, in the shape it takes today: a renamed argument by its new name, each
 * trigger in edit_triggers' words, and only the arguments today's tool takes in this run (`keysOf`, from the tools as
 * sent). A buy with no size was a full one; its sale's reason is the sentence of its rationale that names the stop.
 */
function callToday(p: Part, keysOf: (tool: string) => string[] | null): Part {
  const keys = keysOf(String(p.toolName));
  const recorded = obj(p.input);
  if (!keys || !recorded) return p;
  // A Writer's decision from before the thesis fields: its assumptions and what would prove it wrong are its KPIs, as the migration copied them (lib/replay/rated.ts).
  const a = p.toolName === "submit_thesis" ? (claimNow(recorded) as Row) : recorded;
  const renamed = ARG_RENAMED[String(p.toolName)] ?? {};
  const out: Row = {};
  for (const [k, v] of Object.entries(a)) {
    const name = renamed[k] ?? k;
    if (NOW_A_LIST.has(`${p.toolName}.${name}`)) {
      const list = [...(Array.isArray(out[name]) ? (out[name] as unknown[]) : []), ...(Array.isArray(v) ? v : v == null ? [] : [v])];
      out[name] = [...new Set(list)];
      continue;
    }
    out[name] = ["add", "edit"].includes(name) && Array.isArray(v) ? v.map((t) => (obj(t) ? Object.fromEntries(Object.entries(obj(t)!).map(([f, x]) => [TRIGGER_FIELD[f] ?? f, x])) : t)) : v;
  }
  if (keys.includes("size") && out.size == null) out.size = "full";
  if (keys.includes("sell_reason") && out.sell_if_below != null && out.sell_reason == null) {
    // The rationale's words on the stop, from where it names it ("my stop is $220, where I'd sell if…").
    const sentence = str(a.entry_rationale)?.split(/(?<=\.)\s/).find((x) => /\bstop\b/i.test(x));
    const said = sentence?.slice(sentence.search(/\b(my |the )?stop\b/i));
    if (said) out.sell_reason = said.charAt(0).toUpperCase() + said.slice(1);
    else delete out.sell_if_below;
  }
  // A Writer's view with its reviews: today's save has no triggers. Its review on the next report is the save's Review.
  if (keys.includes("review_after_next_report") && Array.isArray(a.triggers) && out.review == null) {
    const report = (a.triggers as Row[]).find((t) => t.action === "REVIEW" && obj(t.predicate)?.watch === "report");
    if (report) out.review = { after_next_report: true, why: str(report.rationale) ?? "The next report resets the view." };
  }
  // A read of our stocks at its depth (docs/plans/TOOLS.md §3, Dec 10): the work list's read ("actionable", a list's
  // default then, so a list with no detail too) is a row, the whole book ("book") and a read that asked for the research
  // or the raw log are in full; history_limit is gone. The saved cases were all recorded before Dec 10: a list read
  // recorded after it with no detail was a line, and a case cut from such a run needs its detail saved.
  if (p.toolName === "get_theses" && keys.includes("detail")) {
    const named = (Array.isArray(a.tickers) && a.tickers.length > 0) || (Array.isArray(a.ids) && a.ids.length > 0);
    const old = str(a.detail) ?? (named ? null : "actionable");
    const depth = old === "actionable" ? "row" : old === "book" || a.include_research === true || a.include_history === true ? "full" : old;
    if (depth) out.detail = depth;
    else delete out.detail;
  }
  // The Writer's Review object, as today's three flat fields.
  const look = obj(out.review);
  if (keys.includes("review_after_next_report") && look) {
    delete out.review;
    if (look.after_next_report != null) out.review_after_next_report = look.after_next_report;
    if (look.after_event != null) out.review_after_event = look.after_event;
    if (look.why != null) out.review_why = look.why;
  }
  const input = Object.fromEntries(Object.entries(out).filter(([k]) => keys.includes(k)));
  return JSON.stringify(input) === JSON.stringify(recorded) ? p : { ...p, input };
}

// ── The conversation ────────────────────────────────────────────────────

/** One recorded result in today's words. */
function resultToday(p: Part): Part {
  const value = obj(obj(p.output)?.value);
  if (!value) return p;
  if (p.toolName === "get_theses" && obj(value.data)) return { ...p, output: { ...(p.output as Row), value: { ...value, data: getThesesDataToday(obj(value.data)!) } } };
  if (p.toolName === "get_portfolio_context") return { ...p, output: { ...(p.output as Row), value: portfolioToday(value) } };
  // A recorded list_proposals reply, under the name it was merged into (mergedToday runs first).
  if (p.toolName === "get_trades") return { ...p, output: { ...(p.output as Row), value: listProposalsToday(value) } };
  // A one-stock reply from before Dec 10 (TOOLS.md PR 3) is kept as its run read it: its history was in its summary,
  // and its hook took the copy in its data off (today's reply is text; the recorded JSON has no text to take).
  if (p.toolName === "get_stocks" && obj(value.data) && !Array.isArray(obj(value.data)!.stocks) && "priorCoverage" in obj(value.data)!) {
    const { priorCoverage: _said, ...data } = obj(value.data)!;
    void _said;
    return { ...p, output: { ...(p.output as Row), value: { ...value, data } } };
  }
  // The save's refusal of a PASS with reviews, as today's says it of a PASS with a Review.
  if (p.toolName === "submit_thesis" && Array.isArray(value.errors)) {
    const errors = (value.errors as unknown[]).map((e) => (typeof e === "string" && /^triggers: a PASS stores no triggers/.test(e) ? PASS_TAKES_NO_LOOK : e));
    return { ...p, output: { ...(p.output as Row), value: { ...value, errors, ...(value.accepted === false ? { instruction: FIX_THESE_FIELDS } : {}) } } };
  }
  return p;
}

/**
 * The recorded conversation in today's words; a message with nothing to change is returned as it was. A chat's
 * note gets the chat's reply (`chat`). The stocks' triggers are read from the recording as it was (`recorded`): a
 * morning run's book read has moved into its first message by now (scripts/hero-case.ts, bookReadOf). A call to a
 * tool that still exists takes only what today's takes (`keysOf`, the arguments of each tool as sent).
 */
export function inTodaysWords(messages: ModelMessage[], opts: { chat?: boolean; recorded?: ModelMessage[]; keysOf?: (tool: string) => string[] | null } = {}): ModelMessage[] {
  const known = recordedTriggers(opts.recorded ?? messages);
  const keysOf = opts.keysOf ?? (() => null);
  const results = new Map<string, Part>();
  for (const m of messages) if (Array.isArray(m.content)) for (const p of m.content as Part[]) if (p.type === "tool-result" && p.toolName === "update_thesis") results.set(String(p.toolCallId), p);
  const translated = new Map<string, Translated>();
  const out: ModelMessage[] = [];
  for (const m of messages) {
    if ((m.role !== "assistant" && m.role !== "tool") || !Array.isArray(m.content)) {
      out.push(m);
      continue;
    }
    const content = (m.content as Part[]).map(mergedToday).flatMap((p) => {
      if (p.toolName !== "update_thesis") return [p.type === "tool-result" ? resultToday(p) : p.type === "tool-call" ? callToday(p, keysOf) : p];
      const id = String(p.toolCallId);
      if (p.type === "tool-call") {
        const t = updateToday(p, results.get(id), known, opts.chat === true);
        translated.set(id, t);
        return t.calls;
      }
      return p.type === "tool-result" ? (translated.get(id)?.results ?? []) : [p];
    });
    // A message left with nothing (a refused call alone) goes with it.
    if (content.length === 0) continue;
    out.push({ ...m, content } as ModelMessage);
  }
  return out;
}
