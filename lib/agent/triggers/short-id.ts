/**
 * A trigger's short id: the first characters of its id, as git names a commit
 * by the first characters of its hash (expert review F2-3).
 *
 * Every trigger's id is a 36-character uuid that an agent copies to edit or
 * remove it; a row with eight triggers carried about 300 characters of them.
 * An agent is shown the first 4 characters, more only where two triggers on
 * the same stock start alike, and either form names the trigger. A short id
 * is the stored id's own prefix, so it never changes when another trigger is
 * added or removed (numbering them T1, T2 would shift, and an agent working
 * from the morning's book would edit the wrong one).
 *
 * Resolved in one place, `applyTriggerOps` (./ops.ts), the write path the
 * tools and the owner's screen share. Pure.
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

/**
 * The full id an agent's reference names: the id itself, else the one id on
 * the list that starts with it (4 characters or more, any case). A reference
 * that names none, or more than one, comes back as sent, so the op is refused
 * with the stock's ids listed.
 */
export function resolveTriggerId(ref: string, ids: Iterable<string>): string {
  const all = [...ids];
  if (all.includes(ref)) return ref;
  const r = ref.trim().toLowerCase();
  if (r.length < SHORT_ID_MIN) return ref;
  const hits = all.filter((id) => id.toLowerCase().startsWith(r));
  return hits.length === 1 ? hits[0] : ref;
}
