/**
 * Stored triggers as the Dec 4, 2026 heal leaves them
 * (the migration `prisma/migrations/20261204200000_trigger_measures_1_2`): a trigger that
 * watches RSI or an earnings result, alone or inside an "and", comes off
 * (expert review 1.2-6 and 1.2-7). A replay of a row stored before then
 * seeds it this way, the shape production holds once the heal has run.
 */
const REMOVED = new Set(["rsi", "surprise"]);

type Stored = { predicate?: { watch?: unknown; conditions?: Array<{ watch?: unknown }> } };

const removed = (t: Stored) =>
  REMOVED.has(String(t.predicate?.watch)) || (t.predicate?.conditions ?? []).some((c) => REMOVED.has(String(c.watch)));

export function healedTriggers<T>(triggers: T[]): T[] {
  return triggers.filter((t) => !removed(t as Stored));
}

/** A trigger's sentence as the app wrote it before Dec 4, 2026, in the words it reads in now (expert review 1.2-3, g-session-counts). */
export function inTodaysWords(said: string): string {
  return said
    .replace(/\bbelow (\d+(?:\.\d+)?)% from\b/g, "down $1% from")
    .replace(/\babove (\d+(?:\.\d+)?)% from\b/g, "up $1% from")
    .replace(/\bour entry\b/g, "what we paid")
    .replace(/\babove (\d+(?:\.\d+)?)× normal volume\b/g, "on $1× normal volume or more")
    .replace(/\babove (\d+(?:\.\d+)?)% gap up\b/g, "gapped up $1% or more")
    .replace(/\b(\d+) days after the buy\b/g, "$1 trading days after the buy");
}

/**
 * A recorded case as the Dec 4 heal leaves it, in place: every `triggers`
 * list in it (a thesis's, at any depth) is healed, and a `says` list beside
 * a thesis, one sentence per trigger, keeps the sentences of the triggers
 * that stay, in today's words.
 */
export function healCase(c: unknown): void {
  if (Array.isArray(c)) return c.forEach(healCase);
  if (c == null || typeof c !== "object") return;
  const o = c as Record<string, unknown>;
  const thesis = o.thesis as { triggers?: unknown[] } | undefined;
  if (Array.isArray(o.says) && Array.isArray(thesis?.triggers) && o.says.length === thesis.triggers.length) {
    const says = o.says as string[];
    o.says = thesis.triggers.flatMap((t, i) => (healedTriggers([t]).length ? [inTodaysWords(says[i])] : []));
  }
  for (const [k, v] of Object.entries(o)) {
    if (k === "triggers" && Array.isArray(v)) o[k] = healedTriggers(v);
    else if (v && typeof v === "object") healCase(v);
  }
}
