/**
 * What a run wrote that the owner reads, from its calls as today's tools take
 * them (expert review F3, gap g-voice-scan-on-outputs): the voice scan
 * (scripts/voice-count.ts) counts it per agent. Pure.
 *
 * The fields are the tools' own registry's (lib/agent/tools/field-contract.ts):
 * every TEXT field, and the chat's own note on a trade, so a renamed or new
 * tool is scanned without a list here to keep. A list of lines (the Writer's
 * bull and bear cases, its KPIs) is each of its lines; each trigger's reason
 * is its own entry.
 */
import { FIELD_CONTRACT } from "@/lib/agent/tools/field-contract";

export interface Written {
  tool: string;
  field: string;
  text: string;
}

/** The fields whose text the owner reads, per tool. */
const SHOWN: Record<string, string[]> = Object.fromEntries(
  Object.entries(FIELD_CONTRACT).map(([tool, fields]) => [tool, fields.filter((f) => (f.kind === "TEXT" || (f.principalOnly && /note|rationale/.test(f.field))) && f.field !== "about_date").map((f) => f.field)]),
);

/** The trigger lists a call carries; each item's reason (rationale, as the save stores it) is written for the owner. */
const TRIGGER_LISTS = ["add", "edit", "remove", "triggers", "add_triggers", "edit_triggers"];

/** Each line of a field's value: a string, a list of strings, or a list of items with their own text (a struck KPI and why; an opinion edit's new text, not the stored text it quotes). */
function linesOf(v: unknown): Array<{ at: string; text: string }> {
  if (typeof v === "string") return v.trim() ? [{ at: "", text: v }] : [];
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    if (typeof x === "string") return x.trim() ? [{ at: "[]", text: x }] : [];
    if (x && typeof x === "object") {
      return Object.entries(x as Record<string, unknown>).flatMap(([k, y]) => (typeof y === "string" && y.trim() && /text|kpi|reason/.test(k) && k !== "old_text" ? [{ at: `[].${k}`, text: y }] : []));
    }
    return [];
  });
}

/** What one run wrote that the owner reads, from its calls as made. */
export function writtenBy(calls: Array<{ toolName: string; input?: unknown }>): Written[] {
  const out: Written[] = [];
  for (const c of calls) {
    const a = (c.input ?? {}) as Record<string, unknown>;
    for (const f of SHOWN[c.toolName] ?? []) for (const l of linesOf(a[f])) out.push({ tool: c.toolName, field: `${f}${l.at}`, text: l.text });
    for (const f of TRIGGER_LISTS) {
      for (const t of Array.isArray(a[f]) ? (a[f] as Array<Record<string, unknown>>) : []) {
        for (const k of ["rationale", "reason"]) if (typeof t?.[k] === "string" && t[k]) out.push({ tool: c.toolName, field: `${f}.${k}`, text: t[k] as string });
      }
    }
  }
  return out;
}

/**
 * What a written text is, for the voice scan: a note (a stock's note, a closing note, the chat's note on a trade),
 * which the rules' length and tone are for; a reason written beside an action in a line (a trigger's, a sale line's,
 * a struck KPI's); or anything else. An older file's notes were update_thesis's rationale and the chat's
 * close_position and manage_position words: they count as notes too.
 */
export function kindOf(s: Pick<Written, "tool" | "field">): "note" | "reason" | "other" {
  if (s.field === "note") return "note";
  if ((s.tool === "stop_watching" || s.tool === "pass_on_stock") && s.field === "reason") return "note";
  if ((s.tool === "update_thesis" && s.field === "rationale") || (s.tool === "close_position" && s.field === "notes") || (s.tool === "manage_position" && s.field === "reason")) return "note";
  if (/\.(reason|rationale)$/.test(s.field) || s.field === "sell_reason") return "reason";
  return "other";
}
