/**
 * edit_triggers reads each trigger in a call on its own: one that doesn't fit its form is refused alone, in a line,
 * and the others land. SPCX, Dec 26 2026: a Stop watching line that fit was thrown out three times with a Review
 * that didn't, each time under an error of 2,300 to 3,000 characters.
 */
import { z } from "zod";
import { actionLabel } from "./condition/describe";
import type { TriggerOpResult } from "./ops";
import { triggerActionSchema } from "./schema";

type Caught = { input: unknown; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };

/** The item stays in the call as sent, with why in `refused`; `splitRefused` answers it. */
function kept(ctx?: Caught) {
  if (!ctx) return undefined; // Zod asks for a default when it writes the model's definition: there is none.
  const [first] = ctx.error.issues;
  const at = first?.path.length ? `${first.path.map(String).join(".")}: ` : "";
  return { ...(ctx.input && typeof ctx.input === "object" ? ctx.input : { sent: ctx.input }), refused: `${at}${first?.message ?? "It can't be read."}` };
}

/** A `refused` copied from an earlier call says nothing about this one. */
const asSent = (x: unknown) => (x && typeof x === "object" && "refused" in x ? { ...x, refused: undefined } : x);

/** One item of a call's `add`, `edit` or `remove`. What the model is sent for it is unchanged. */
export function each<T extends z.ZodTypeAny>(item: T) {
  return z.preprocess(asSent, item).catch(kept as never);
}

/** A call's items that fit their form, and a refused op for each that didn't. Pure. */
export function splitRefused<A, E, R>(call: { add?: A[]; edit?: E[]; remove?: R[] }): { add: A[]; edit: E[]; remove: R[]; refused: TriggerOpResult[] } {
  const refused: TriggerOpResult[] = [];
  const fits = <T>(op: TriggerOpResult["op"], items: T[] | undefined): T[] =>
    (items ?? []).filter((item) => {
      const sent = (item ?? {}) as Record<string, unknown>;
      if (typeof sent.refused !== "string") return true;
      const id = typeof sent.id === "string" ? sent.id : "";
      refused.push({ op, id, ok: false, text: op === "add" ? `Added: ${addWords(sent)}` : `${op === "edit" ? "Edit" : "Remove"} trigger ${id || "with no id"}`, reason: sent.refused });
      return false;
    });
  return { add: fits("add", call.add), edit: fits("edit", call.edit), remove: fits("remove", call.remove), refused };
}

/** An add with no sentence to give, its condition unread: what it does and its own reason. */
function addWords(sent: Record<string, unknown>): string {
  if (typeof sent.playbook_trigger === "string") return sent.playbook_trigger;
  const what = triggerActionSchema.safeParse(sent.action).success ? actionLabel(String(sent.action)).replace(/ if$/, "") : "a trigger";
  const why = [sent.reason, sent.rationale].find((r) => typeof r === "string" && r.trim());
  return why ? `${what} ("${why}")` : what;
}
