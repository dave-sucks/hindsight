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
 *
 * Whose analyst: a name is only unique inside one account, so today's analyst
 * is looked up in the case's account, and there in the case's book (paper or
 * live) when it has one in both. A case that can't say its account takes the
 * name's one account, and is left alone when two accounts have an analyst of
 * that name.
 */

export interface TodaysAnalyst {
  name: string;
  analystPrompt: string | null;
  setupIds: string[];
  /** The account it belongs to: a name is matched inside the case's account. */
  accountId?: string | null;
  /** "PAPER" or "LIVE": when one account has the name in both books, the case's own book wins. */
  tradingEnvironment?: string | null;
}

/** Whose case it is: the account it was cut from and that account's book, each where the case can say. */
export interface CaseBook {
  accountId?: string | null;
  environment?: string | null;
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

/** The id the case saved for its analyst (a pinned chat's), or null: one way to its account. */
export function caseAnalystId(c: { promptArgs: Json }): string | null {
  const spot = analystSpots(c.promptArgs)[0];
  return spot && typeof spot.at.id === "string" ? spot.at.id : null;
}

const same = (a: readonly string[] | null, b: readonly string[]) => a != null && a.length === b.length && a.every((x, i) => x === b[i]);

export interface TodaysAnalystResult<C> {
  case: C;
  change: AnalystChange | null;
  /** The analyst the case names, when the case's account has none of that name today. */
  unknown: string | null;
  /** The analyst the case names, when the case can't say its account and two accounts have one of that name. */
  severalAccounts: string | null;
}

/**
 * The case with its analyst's strategy text and playbook list as they are
 * today, and what changed; `change` is null when the case names no analyst,
 * names one its account doesn't have today (it is left as it was), names one
 * that two accounts have while the case can't say which is its own, or
 * already carries today's. The case given is not touched.
 */
export function withTodaysAnalyst<C extends { promptArgs: Json }>(c: C, analysts: readonly TodaysAnalyst[], book: CaseBook = {}): TodaysAnalystResult<C> {
  const left = { case: c, change: null, unknown: null, severalAccounts: null };
  const next = structuredClone(c);
  const spots = analystSpots(next.promptArgs);
  if (!spots.length) return left;
  const name = String(spots[0].at[spots[0].nameKey]);
  const byName = analysts.filter((a) => a.name === name);
  if (book.accountId == null && new Set(byName.map((a) => a.accountId ?? null)).size > 1) return { ...left, severalAccounts: name };
  const named = book.accountId == null ? byName : byName.filter((a) => a.accountId === book.accountId);
  const today = named.find((a) => book.environment != null && a.tradingEnvironment === book.environment) ?? named[0];
  if (!today || today.analystPrompt == null) return { ...left, unknown: name };
  const main = spots[0];
  const playbooksWas = Array.isArray(main.at.setupIds) ? (main.at.setupIds as string[]) : null;
  const was = String(main.at[main.textKey]);
  if (spots.every((s) => s.at[s.textKey] === today.analystPrompt) && same(playbooksWas, today.setupIds)) return left;
  for (const s of spots) {
    s.at[s.textKey] = today.analystPrompt;
    if (s.playbooks) s.at.setupIds = [...today.setupIds];
  }
  return { ...left, case: next, change: { analyst: name, was: was.length, is: today.analystPrompt.length, playbooksWas, playbooksAre: [...today.setupIds] } };
}

/**
 * What scripts/hero-case-analysts.ts was asked: `[--dry-run] [--account <id>] [case ...]`, in any order. The
 * word after `--account` is the account's id and never a case's name; with no `--account`, every word that
 * isn't a flag is a case. No case named means every case.
 */
export function analystsScriptArgs(args: readonly string[]): { dryRun: boolean; account: string | null; cases: string[] } {
  const accountAt = args.indexOf("--account");
  const account = accountAt >= 0 ? (args[accountAt + 1] ?? null) : null;
  if (accountAt >= 0 && (!account || account.startsWith("--"))) throw new Error("--account needs the account's id");
  return { dryRun: args.includes("--dry-run"), account, cases: args.filter((a, i) => !a.startsWith("--") && !(accountAt >= 0 && i === accountAt + 1)) };
}
