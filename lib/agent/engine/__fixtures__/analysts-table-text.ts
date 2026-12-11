/**
 * ER-150's review (2026-12-10): the analysts are one table in the Portfolio Manager's first message, each one's
 * room, sizes and playbooks, so its text names the table where it said each analyst's room.
 */
const ANALYSTS_TABLE_MANAGER: Array<[string, string]> = [
  [
    "every trade waiting for the owner; above the table is each analyst's room. Read them",
    "every trade waiting for the owner; above the table are the analysts, each one's room, sizes and playbooks. Read them",
  ],
  ["Each analyst's room is in your first message: a paused", "Each analyst's room is in the analysts table in your first message: a paused"],
];

/** The Portfolio Manager's own text naming the analysts table. */
export function withAnalystsTableManager(text: string): string {
  return ANALYSTS_TABLE_MANAGER.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`analysts-table-text: not found: ${was.slice(0, 60)}`);
    return t.split(was).join(is);
  }, text);
}
