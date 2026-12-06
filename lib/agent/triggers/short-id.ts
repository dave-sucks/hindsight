/**
 * A trigger's short id: the first characters of its id, as git names a commit
 * by the first characters of its hash (expert review F2-3).
 *
 * Every trigger's id is a 36-character uuid that an agent copies to edit or
 * remove it; a row with eight triggers carried about 300 characters of them.
 * An agent is shown the first 4 characters, more only where two triggers on
 * the same stock start alike, and either form names the trigger.
 *
 * A short id is the stored id's own prefix, so it names the same trigger
 * however the others change. What an agent is shown can grow by a character
 * when a look-alike arrives and shrink when it leaves; an id it already holds
 * still resolves, or, when it now starts two triggers, is refused with both
 * named. It can name a different trigger only if its own was removed and a
 * new one starts with the same 4 characters: about 1 in 65,536. Numbering
 * them T1, T2 would shift on every removal, and an agent working from the
 * morning's book would edit the wrong one.
 *
 * Resolved in one place, `applyTriggerOps` (./ops.ts), the write path the
 * tools and the owner's screen share, over the stock's triggers and the
 * rules it inherits together. Pure.
 */

/** The fewest characters a short id shows. */
export const SHORT_ID_MIN = 4;

/** Each id's shortest prefix, at least 4 characters, that no other id on the list starts with. */
export function shortIds(ids: Iterable<string>): Map<string, string> {
  const all = [...new Set([...ids].filter(Boolean))];
  const out = new Map<string, string>();
  for (const id of all) {
    let n = Math.min(SHORT_ID_MIN, id.length);
    while (n < id.length && all.some((o) => o !== id && o.startsWith(id.slice(0, n)))) n++;
    out.set(id, id.slice(0, n));
  }
  return out;
}

/** One id's short form among the stock's ids. */
export function shortIdOf(id: string, ids: Iterable<string>): string {
  return shortIds([id, ...ids]).get(id) ?? id;
}

/** The ids on the list a reference of 4 characters or more starts (any case); none for a shorter one. */
export function idsStartedBy(ref: string, ids: Iterable<string>): string[] {
  const r = ref.trim().toLowerCase();
  if (r.length < SHORT_ID_MIN) return [];
  return [...ids].filter((id) => id.toLowerCase().startsWith(r));
}

/**
 * The full id an agent's reference names: the id itself, else the one id on
 * the list that starts with it. A reference that names none, or starts more
 * than one, comes back as sent, so the op is refused: with the stock's ids
 * listed, or with the triggers it starts named.
 */
export function resolveTriggerId(ref: string, ids: Iterable<string>): string {
  const all = [...ids];
  if (all.includes(ref)) return ref;
  const hits = idsStartedBy(ref, all);
  return hits.length === 1 ? hits[0] : ref;
}
