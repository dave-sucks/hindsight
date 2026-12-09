/**
 * The cases' expectations name the tools as they were before 2026-11-18
 * (update_thesis, close_position, manage_position). A run on today's tools is
 * graded in that shape, so one case scores before and after the change alike:
 * a sale or an add as the old trade call, and a run's thesis calls on one
 * stock (the note, the trigger edits, the conviction, the catalyst date, a
 * watch change) as one update_thesis, the way one call carried them.
 */
import type { Call } from "./action";

const THESIS_DOORS = new Set(["write_note", "edit_triggers", "set_conviction", "set_catalyst_date", "stop_watching", "watch_again"]);

/**
 * What the run knew that the old shape needs: the chat (its note is the owner's), the trim that woke a trigger run,
 * and each stock's thesis id in the case (by ticker, thesesIn), so a trade can be paired with its stock's note.
 */
export interface OldShapeRun { isChat?: boolean; firedTrim?: { ticker: string; pct: number }; theses?: Readonly<Record<string, string>> }

/**
 * The trades whose card takes its reason from the run's note on the stock (putNotesOnRunProposals,
 * lib/proposals/auto-writeup.ts): today's place_trade, sell, add and withdraw_trade have no reason field in a run,
 * so a case asks for the note with them, as it does with a thesis edit. Their old calls carried their own reason.
 */
const TRADES = new Set(["place_trade", "sell", "add", "withdraw_trade", "close_position", "manage_position"]);
const tickerOf = (c: Call) => {
  const a = (c.input ?? {}) as Record<string, unknown>;
  const t = a.ticker ?? a.symbol;
  return typeof t === "string" ? t.trim().toUpperCase() : "";
};

/** Each stock's thesis id named anywhere in a case: an object with a ticker and an id, or a "[MU](thesis:…)" link; JSON in a string is read too. */
export function thesesIn(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const seen = new Set<unknown>();
  const walk = (v: unknown): void => {
    if (v == null || seen.has(v)) return;
    if (typeof v === "string") {
      for (const m of v.matchAll(/\[\$?([A-Z][A-Z.]{0,6})\]\(thesis:([a-z0-9]{20,})\)/g)) out[m[1]] ??= m[2];
      const t = v.trim();
      if ((t.startsWith("{") || t.startsWith("[")) && t.length > 2) {
        try {
          walk(JSON.parse(t));
        } catch {
          /* not JSON */
        }
      }
      return;
    }
    if (typeof v !== "object") return;
    seen.add(v);
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (typeof o.ticker === "string" && typeof o.id === "string" && /^[a-z0-9]{20,}$/.test(o.id)) out[o.ticker.toUpperCase()] ??= o.id;
    Object.values(o).forEach(walk);
  };
  walk(value);
  return out;
}

/** The theses the run wrote a note on (not the chat's: its note is the owner's). */
function notedTheses(calls: Call[]): Set<string> {
  return new Set(
    calls.flatMap((c) => {
      const a = (c.input ?? {}) as Record<string, unknown>;
      return c.toolName === "write_note" && typeof a.note === "string" && a.note.trim() && typeof a.thesis_id === "string" ? [a.thesis_id] : [];
    }),
  );
}

/**
 * `pool` with each trade marked `noteless` when the run wrote no note on its stock (its ticker's thesis in
 * `run.theses`). Not the chat's, whose trades the owner asked for; a trade whose stock the case doesn't name is
 * left as it is and listed by explainOldShape.
 */
export function withTradeNotes(pool: Call[], calls: Call[], run: OldShapeRun = {}): Call[] {
  if (run.isChat) return pool;
  const noted = notedTheses(calls);
  return pool.map((c) => {
    if (!TRADES.has(c.toolName)) return c;
    const thesis = run.theses?.[tickerOf(c)];
    return thesis && !noted.has(thesis) ? { ...c, input: { ...(c.input as object), noteless: true } } : c;
  });
}

/** One of today's calls as the old tool's input. */
function oneInOldShape(c: Call, run: OldShapeRun = {}): Call {
  const a = (c.input ?? {}) as Record<string, unknown>;
  const keep = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  switch (c.toolName) {
    case "sell": {
      // Left out on a run a trim woke, the percent is that trim's size, as sell does (sell.ts).
      const trim = run.firedTrim && String(a.ticker ?? "").toUpperCase() === run.firedTrim.ticker.toUpperCase() ? run.firedTrim.pct : undefined;
      const percent = typeof a.percent === "number" ? a.percent : trim;
      return typeof percent === "number" && percent < 100
        ? { toolName: "manage_position", input: keep({ symbol: a.ticker, action: "partial_close", close_pct: percent, reason: a.note }) }
        : { toolName: "close_position", input: keep({ ticker: a.ticker, belief_survived: a.belief_survived, notes: a.note }) };
    }
    case "add":
      return { toolName: "manage_position", input: keep({ symbol: a.ticker, action: "add_to_position", add_notional: a.notional, reason: a.note }) };
    case "pass_on_stock":
      return { toolName: "record_thesis", input: keep({ ticker: a.ticker, direction: "PASS", reasoning_summary: a.reason }) };
    case "write_note":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, rationale: a.note, verdict: a.verdict, conviction: a.conviction, conviction_rationale: a.conviction_rationale, outlook: a.outlook, opinion: a.opinion, answers_update_id: a.answers_update_id, trigger_id: a.trigger_id }) };
    case "edit_triggers":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, trigger_id: a.trigger_id, add_triggers: a.add, edit_triggers: a.edit, remove_trigger_ids: Array.isArray(a.remove) ? a.remove.map((r: unknown) => (typeof r === "string" ? r : (r as { id?: unknown })?.id)) : undefined, setup_id: a.setup_id }) };
    case "set_conviction":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, conviction: a.conviction, conviction_rationale: a.conviction_rationale }) };
    case "set_catalyst_date":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, catalyst_date: a.catalyst_date }) };
    case "stop_watching":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, change_status: "ARCHIVED", rationale: a.reason }) };
    case "watch_again":
      return { toolName: "update_thesis", input: keep({ thesis_id: a.thesis_id, change_status: "WATCHING" }) };
    default:
      return c;
  }
}

/** The one-job tools, and the field each one's old shape keys on (a stock, or a thesis). */
const KEY_OF: Record<string, string> = {
  sell: "ticker", add: "ticker", pass_on_stock: "ticker",
  write_note: "thesis_id", edit_triggers: "thesis_id", set_conviction: "thesis_id", set_catalyst_date: "thesis_id", stop_watching: "thesis_id", watch_again: "thesis_id",
};

/** The tools the old shape renames: a rule that names one is graded on the run's own calls (action.ts `score`). */
export const RENAMED_TOOLS: ReadonlySet<string> = new Set(Object.keys(KEY_OF));

/** A run's calls in the old shape: today's thesis calls on one stock merged into one update_thesis. The chat's write_note is the owner's note, as it was. */
export function inOldShape(calls: Call[], run: OldShapeRun | boolean = {}): Call[] {
  return explainOldShape(calls, run).graded;
}

/**
 * The same, with every call of today's tools that could not be put in the old
 * shape faithfully: one missing the stock or thesis its old call keyed on. It
 * is graded as translated, and listed, so nothing is credited or dropped unseen.
 */
export function explainOldShape(calls: Call[], runOrChat: OldShapeRun | boolean = {}): { graded: Call[]; unmapped: Array<{ toolName: string; input: unknown; why: string }> } {
  const run: OldShapeRun = typeof runOrChat === "boolean" ? { isChat: runOrChat } : runOrChat;
  const isChat = !!run.isChat;
  const unmapped = calls.flatMap((c) => {
    if (!isChat && run.theses && TRADES.has(c.toolName) && !run.theses[tickerOf(c)]) return [{ toolName: c.toolName, input: c.input, why: `no thesis for ${tickerOf(c) || "its stock"} in the case, so its note isn't checked` }];
    const key = KEY_OF[c.toolName];
    if (!key || (isChat && c.toolName === "write_note")) return [];
    const v = ((c.input ?? {}) as Record<string, unknown>)[key];
    return typeof v === "string" && v.trim() ? [] : [{ toolName: c.toolName, input: c.input, why: `no ${key}` }];
  });
  return { graded: translate(calls, run), unmapped };
}

/**
 * Every update_thesis a case was written against carried a note, so its
 * `call` rules ask for one: a run's thesis edits on a stock with no note are
 * marked `noteless`, which a `call` rule never matches and a `never` rule still does (action.ts).
 * Not the chat's: its note is the owner's, which answers nothing, so its edits stand alone.
 */
function translate(calls: Call[], run: OldShapeRun): Call[] {
  const isChat = !!run.isChat;
  const out: Call[] = [];
  const merged = new Map<string, Record<string, unknown>>();
  for (const c of calls) {
    const old = isChat && c.toolName === "write_note" ? c : oneInOldShape(c, run);
    if (!THESIS_DOORS.has(c.toolName) || old.toolName !== "update_thesis") {
      out.push(old);
      continue;
    }
    const a = old.input as Record<string, unknown>;
    const key = String(a.thesis_id ?? "");
    const into = merged.get(key);
    if (!into) {
      const fresh = { ...a };
      merged.set(key, fresh);
      out.push({ toolName: "update_thesis", input: fresh });
      continue;
    }
    for (const [k, v] of Object.entries(a)) {
      into[k] = Array.isArray(v) && Array.isArray(into[k]) ? [...(into[k] as unknown[]), ...v] : into[k] ?? v;
    }
  }
  for (const input of merged.values()) {
    if (isChat || (typeof input.rationale === "string" && input.rationale.trim())) delete input.noteless;
    else input.noteless = true;
  }
  return withTradeNotes(out, calls, run);
}

/**
 * The run's own calls, each thesis edit marked `noteless` when the old shape marks its stock's update_thesis so:
 * a rule in today's names (watch_again, edit_triggers) then asks for the note its old-name rule did (F3, second
 * read of #1331). A sale, an add and a take-back are marked by their stock's note too (withTradeNotes).
 */
export function todayWithNoteless(calls: Call[], run: OldShapeRun | boolean = {}): Call[] {
  const r: OldShapeRun = typeof run === "boolean" ? { isChat: run } : run;
  const noteless = new Set(
    translate(calls, r).flatMap((c) => (c.toolName === "update_thesis" && (c.input as { noteless?: boolean }).noteless ? [String((c.input as { thesis_id?: unknown }).thesis_id ?? "")] : [])),
  );
  const doors = calls.map((c) =>
    THESIS_DOORS.has(c.toolName) && noteless.has(String(((c.input ?? {}) as { thesis_id?: unknown }).thesis_id ?? "")) ? { ...c, input: { ...(c.input as object), noteless: true } } : c,
  );
  return withTradeNotes(doors, calls, r);
}

/**
 * Whether a run's thesis edits or trades so far still wait for their note: a review ends
 * with its note, and since 2026-11-18 the note and a trigger edit or a trade are two
 * calls where one carried both. A replay that stopped at the edit graded
 * a run that was about to write its note as one that never did.
 */
export function waitsForNote(calls: Call[], run: OldShapeRun = {}): boolean {
  if (run.isChat) return false;
  return translate(calls, run).some((c) => (c.input as { noteless?: boolean } | null)?.noteless === true);
}
