/**
 * todays-analyst.ts — a saved case's analyst with the strategy it has today
 * (scripts/hero-case-analysts.ts writes the case files with it).
 *
 * A case rebuilds its instructions, its tools and most of its facts with
 * today's code, but its analyst is the one it saved when it was cut. When the
 * owner rewrites an analyst's strategy, the case goes on sending the old
 * one, and a score says how the old strategy does (gap g-case-analyst-text).
 *
 * What is today's: the strategy text and the playbook list, which are one
 * thing (the text names the playbooks it buys on). What stays the case's:
 * the name, the sizes (made-up figures, lib/agent/yardstick/made-up-account.ts),
 * the universe, and everything about the stock and its day.
 */

export interface TodaysAnalyst {
  name: string;
  analystPrompt: string | null;
  setupIds: string[];
  /** "PAPER" or "LIVE": when two analysts share a name, the case's own book wins. */
  tradingEnvironment?: string | null;
}

export interface AnalystChange {
  analyst: string;
  /** Characters of the strategy text the case carried, and carries now. */
  was: number;
  is: number;
  /** The playbook list the case carried (null when it saved none), and carries now. */
  playbooksWas: string[] | null;
  playbooksAre: string[];
}

type Json = Record<string, unknown>;

const isObject = (x: unknown): x is Json => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Where a case keeps its analyst, by the shapes the cutter has written: a
 * morning run's `config` (and the copy on `runInput.analyst`, its text under
 * `mandate`), a trigger run's or a Writer's `analyst`, a pinned chat's
 * `scopedAnalyst`, and an old Writer case's loose fields.
 */
function analystSpots(promptArgs: Json): Array<{ at: Json; nameKey: "name" | "analystName"; textKey: "analystPrompt" | "mandate"; playbooks: boolean }> {
  const spots: ReturnType<typeof analystSpots> = [];
  for (const key of ["config", "analyst", "scopedAnalyst"] as const) {
    const a = promptArgs[key];
    if (!isObject(a) || typeof a.name !== "string") continue;
    if (typeof a.analystPrompt === "string") spots.push({ at: a, nameKey: "name", textKey: "analystPrompt", playbooks: true });
    else if (typeof a.mandate === "string") spots.push({ at: a, nameKey: "name", textKey: "mandate", playbooks: true });
  }
  if (typeof promptArgs.analystName === "string" && typeof promptArgs.analystPrompt === "string") spots.push({ at: promptArgs, nameKey: "analystName", textKey: "analystPrompt", playbooks: true });
  const copy = isObject(promptArgs.runInput) ? promptArgs.runInput.analyst : null;
  // The run input's copy has the text only: the playbooks are read from the config.
  if (isObject(copy) && typeof copy.name === "string" && typeof copy.mandate === "string") spots.push({ at: copy, nameKey: "name", textKey: "mandate", playbooks: false });
  return spots;
}

/** The name of the analyst a case was cut for, or null (a chat on the whole account, a case that saved none). */
export function caseAnalyst(c: { promptArgs: Json }): string | null {
  const spot = analystSpots(c.promptArgs)[0];
  return spot ? String(spot.at[spot.nameKey]) : null;
}

const same = (a: readonly string[] | null, b: readonly string[]) => a != null && a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The case with its analyst's strategy text and playbook list as they are
 * today, and what changed; `change` is null when the case names no analyst,
 * names one that isn't on the list (it is left as it was), or already
 * carries today's. The case given is not touched.
 */
export function withTodaysAnalyst<C extends { promptArgs: Json }>(c: C, analysts: readonly TodaysAnalyst[], environment?: string | null): { case: C; change: AnalystChange | null; unknown: string | null } {
  const next = structuredClone(c);
  const spots = analystSpots(next.promptArgs);
  if (!spots.length) return { case: c, change: null, unknown: null };
  const name = String(spots[0].at[spots[0].nameKey]);
  const named = analysts.filter((a) => a.name === name);
  const today = named.find((a) => environment != null && a.tradingEnvironment === environment) ?? named[0];
  if (!today || today.analystPrompt == null) return { case: c, change: null, unknown: name };
  const main = spots[0];
  const playbooksWas = Array.isArray(main.at.setupIds) ? (main.at.setupIds as string[]) : null;
  const was = String(main.at[main.textKey]);
  if (spots.every((s) => s.at[s.textKey] === today.analystPrompt) && same(playbooksWas, today.setupIds)) return { case: c, change: null, unknown: null };
  for (const s of spots) {
    s.at[s.textKey] = today.analystPrompt;
    if (s.playbooks) s.at.setupIds = [...today.setupIds];
  }
  return { case: next, change: { analyst: name, was: was.length, is: today.analystPrompt.length, playbooksWas, playbooksAre: [...today.setupIds] }, unknown: null };
}
