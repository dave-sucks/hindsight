/**
 * The situations a stock is in, as codes, read off the work-flag list
 * (needs-action.ts) and the row's other fields; and `listsTheStock`, which
 * stocks get a full row on the morning read. Pure. A stock can be in several
 * (MU, 2026-10-07: a fired review, and 75% of the way to its upside level).
 */
import type { NeedsAction, NeedsActionInput } from "@/lib/agent/needs-action";
import type { Trigger } from "@/lib/agent/triggers/types";
import { isGroup, measureOf, shapeOf, type MeasureDef, type Wake, type When } from "@/lib/agent/triggers/condition";
import { isReviewClock } from "@/lib/agent/triggers/levels";
import { actionLabel, conditionWhy, trimPctOf } from "@/lib/agent/triggers/condition/describe";
import { needsActionFlag } from "@/lib/agent/needs-action-line";

/**
 * Why a stock is in front of its analyst now. A trigger written in advance
 * fired (a sale or trim, a buy, an add); something happened (a report coming
 * or out, a filing, news or a big move); it is time to look again (a review, a floor to fix, a stock
 * just sold). Promoted to live is its own case.
 */
export type SituationCode =
  | "PROMOTED_AWAITING" | "SALE_FIRED" | "BUY_FIRED" | "ADD_FIRED"
  | "REPORT_AHEAD" | "REPORT" | "FILING" | "NEWS"
  | "PROTECTION" | "REVIEW_DUE" | "SOLD_ONE_REVIEW";

/** What a stock's situations are read from: the work-flag list and the row's other fields. */
export interface SituationSources {
  /** computeNeedsAction's list, lead first. */
  needs: NeedsAction[];
  /** The ladder the list was read from, for each fire's measures. */
  triggers: Trigger[];
  status: string;
  /** The resolver's label (ENTER_NOW, PROMOTED_DECIDE_TODAY …). */
  actionability: string | null;
  buyBlockedByFull: boolean;
  soldReview?: boolean;
}

/** The measures a condition watches, groups walked. */
export function measuresOf(predicate: unknown): MeasureDef[] {
  const out: MeasureDef[] = [];
  const walk = (w: When): void => {
    if (isGroup(w)) return w.conditions.forEach(walk);
    const m = measureOf(w);
    if (m) out.push(m); // a removed kind has no measure
  };
  const w = shapeOf(predicate);
  if (w) walk(w);
  return out;
}

/** What a review on this condition is about, each once, in the condition's order: a report coming or out, a filing, or news and a big move (each measure's `wakes`). */
export function wakesOf(predicate: unknown): Wake[] {
  const out: Wake[] = [];
  const walk = (w: When): void => {
    if (isGroup(w)) return w.conditions.forEach(walk);
    const wake = measureOf(w)?.wakes?.(w);
    if (wake && !out.includes(wake)) out.push(wake);
  };
  const w = shapeOf(predicate);
  if (w) walk(w);
  // News is the card for something happening in general; a report or a filing is its own card and says what to read.
  return out.some((x) => x !== "NEWS") ? out.filter((x) => x !== "NEWS") : out;
}

/**
 * A fire or a match. A trade the trigger was written for is that trade's situation: the decision was made
 * when it was written. A review is what its trigger watches: a report coming or out, a filing, news or a big
 * move (expert review 3.3); anything else, the clock or a price reaching a level, is a review.
 */
function fireCodes(s: SituationSources, triggerId: string, action: string): SituationCode[] {
  const held = s.status === "HOLDING";
  if ((action === "EXIT" || action === "TRIM") && held) return ["SALE_FIRED"];
  if (action === "ENTER" && !held) return ["BUY_FIRED"];
  if (action === "ADD" && held) return ["ADD_FIRED"];
  const woken = wakesOf(s.triggers.find((t) => t.id === triggerId)?.predicate);
  return woken.length ? woken : ["REVIEW_DUE"];
}

function flagCodes(s: SituationSources, f: NeedsAction): SituationCode[] {
  switch (f.kind) {
    case "PROMOTED_AWAITING_RESOLUTION":
      return ["PROMOTED_AWAITING"];
    case "SALE_DECLINED":
      return ["SALE_FIRED"];
    case "TRIGGER_FIRED":
      return [f, ...(f.alsoFired ?? [])].flatMap((x) => fireCodes(s, x.triggerId, x.action));
    case "TRIGGER_MATCHING_NOW":
      return fireCodes(s, f.triggerId, f.action);
    case "FLOOR_TOO_FAR":
    case "UNPROTECTED_GAIN":
      return ["PROTECTION"];
    case "REVIEW_DUE":
      return ["REVIEW_DUE"];
  }
}

/** The situations a stock is in, in the list's order, then the row's other sources; each code once. */
export function situationsFor(s: SituationSources): SituationCode[] {
  const codes = s.needs.flatMap((f) => flagCodes(s, f));
  if (s.actionability === "PROMOTED_DECIDE_TODAY") codes.push("PROMOTED_AWAITING");
  if (s.buyBlockedByFull || s.actionability === "ENTER_NOW") codes.push("BUY_FIRED");
  if (s.soldReview) codes.push("SOLD_ONE_REVIEW");
  return [...new Set(codes)];
}

/** The triggers that put the stock in front of its analyst: each that fired or is true now, and the review clock when it is due. */
export function raisedBy(s: SituationSources): string[] {
  const ids = s.needs.flatMap((f) => {
    switch (f.kind) {
      case "TRIGGER_FIRED":
        return [f, ...(f.alsoFired ?? [])].map((x) => x.triggerId);
      case "TRIGGER_MATCHING_NOW":
        return [f.triggerId];
      case "REVIEW_DUE":
        return s.triggers.filter(isReviewClock).slice(0, 1).map((t) => t.id);
      default:
        return [];
    }
  });
  return [...new Set(ids)];
}

/**
 * Each situation once, in the rank its text prints in: its name in a few plain
 * words (the thesis sheet's flag line), and its skill file
 * (lib/agent/engine/skills/, read by lib/agent/situation-skills.ts): what to
 * find out, what can follow and what done looks like, with a part for a stock
 * we hold and a part for a stock we watch where the two differ. Nothing here
 * or anywhere else writes a word of a skill (promoted to live moved to its
 * file in expert review 3.5-9).
 */
export const SITUATIONS: Record<SituationCode, { name: string; skill: string }> = {
  PROMOTED_AWAITING: { name: "promoted to live", skill: "promoted.md" },
  SALE_FIRED: { name: "possible sell", skill: "sale-fired.md" },
  BUY_FIRED: { name: "possible buy", skill: "buy-fired.md" },
  ADD_FIRED: { name: "possible add", skill: "add-fired.md" },
  REPORT_AHEAD: { name: "report coming", skill: "report-ahead.md" },
  REPORT: { name: "report out", skill: "report.md" },
  FILING: { name: "SEC filing", skill: "filing.md" },
  // A review woken by the Market Reviewer's high note, a sharp move or heavy volume.
  NEWS: { name: "news or big move", skill: "news.md" },
  PROTECTION: { name: "floor to fix", skill: "floor-to-fix.md" },
  REVIEW_DUE: { name: "review", skill: "review.md" },
  SOLD_ONE_REVIEW: { name: "just sold", skill: "just-sold.md" },
};

/**
 * A situation as an agent reads it named: its name with a capital, the words its tag opens with ("Possible sell").
 * Never its code: an agent that read "SALE_FIRED" wrote it into the notes the owner reads (expert review F1-22).
 */
/** The situation an agent names: by its name as a row says it ("Possible sell", any case), or by its code. Null when it is neither. */
export function situationNamed(said: string | null | undefined): SituationCode | null {
  const s = (said ?? "").trim().toLowerCase();
  if (!s) return null;
  return (Object.keys(SITUATIONS) as SituationCode[]).find((c) => c.toLowerCase() === s || SITUATIONS[c].name.toLowerCase() === s) ?? null;
}

export const situationSaid = (code: SituationCode): string => {
  const name = SITUATIONS[code]?.name ?? String(code);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Situations the trigger run can't answer, so the morning run does: a sold stock is put back on watch, and the trigger run can't change a stock's status. */
const NOT_FOR_THE_TRIGGER_RUN: ReadonlySet<SituationCode> = new Set(["SOLD_ONE_REVIEW"]);

/** The codes whose text a stock calls for: on a promoted stock, only the promotion's; in a trigger run, none it can't answer. */
export function guidanceCodes(status: string, codes: readonly SituationCode[], runMode?: string): SituationCode[] {
  if (status === "PROMOTED") return ["PROMOTED_AWAITING"];
  return runMode === "INTRADAY_TACTICAL" ? codes.filter((c) => !NOT_FOR_THE_TRIGGER_RUN.has(c)) : [...codes];
}

/** A situation on one stock, in the one wording every place uses. */
export interface SituationLabel {
  code: SituationCode;
  name: string;
  /** What raised it on this stock: the trigger's condition, or the one fact a code check has. Null when there is nothing to add. */
  detail: string | null;
  /**
   * The tag every place prints: the decision on the table, then why. A trigger's action is the decision
   * and its condition the why ("Possible sell · below $804", "Review · every 30 days"); a check in the code
   * is its name, then its fact ("Floor to fix · 20.5% under what we paid, widest stop 10%").
   */
  text: string;
  /** Whether today's lead flag is what put the stock in it. */
  lead: boolean;
}

/** The decision a trigger puts on the table, by its action. A review names no direction: the review decides. */
const DECISION: Record<string, string> = { EXIT: "Possible sell", TRIM: "Possible trim", ENTER: "Possible buy", ADD: "Possible add", REVIEW: "Review" };
/** A trim says its size: "Possible trim 30%". */
const decisionOf = (action: string, t?: { trimPct?: number | null }) => (action === "TRIM" && t ? `${DECISION.TRIM} ${trimPctOf(t)}%` : (DECISION[action] ?? actionLabel(action)));

/** A trigger as a flagged stock's tag: its action as the decision, then what it watches. "Possible sell · below $804". */
export function triggerTag(t: { action: string; predicate: unknown; trimPct?: number | null }): string {
  return tag(decisionOf(t.action, t), conditionWhy(t.predicate));
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const tag = (decision: string, why: string | null) => (why ? `${decision} · ${why}` : decision);

type Raised = { codes: SituationCode[]; detail: string | null; decision?: string };

/** What raised a flag: a trigger (its action is the decision, its condition the why), or the one fact a code check carries. */
function flagDetail(s: SituationSources, f: NeedsAction): Raised[] {
  // The fired trigger as saved; one no longer on the stock falls back to the fire's own words.
  const fired = (id: string, action: string, fallback: string): Raised => {
    const t = s.triggers.find((x) => x.id === id);
    return { codes: fireCodes(s, id, action), detail: t ? conditionWhy(t.predicate) : fallback, decision: decisionOf(action, t) };
  };
  switch (f.kind) {
    case "TRIGGER_FIRED":
      return [f, ...(f.alsoFired ?? [])].map((x) => fired(x.triggerId, x.action, x.summary));
    case "TRIGGER_MATCHING_NOW":
      return [fired(f.triggerId, f.action, f.predicateSummary)];
    case "SALE_DECLINED": {
      const flag = needsActionFlag(f);
      return [{ codes: flagCodes(s, f), detail: `${flag.name.toLowerCase()}${flag.detail ? `, ${flag.detail}` : ""}`, decision: DECISION.EXIT }];
    }
    case "REVIEW_DUE": {
      // The review clock is a trigger ("Review every 30 days"): the first one on the stock, as reviewDue reads it.
      const clock = s.triggers.find(isReviewClock);
      const late = needsActionFlag(f).detail;
      return [{ codes: flagCodes(s, f), detail: clock ? `${conditionWhy(clock.predicate)}${late ? `, ${late}` : ""}` : late, decision: DECISION.REVIEW }];
    }
    default:
      return [{ codes: flagCodes(s, f), detail: needsActionFlag(f).detail }];
  }
}

/** Every situation the stock is in, lead first, each in the one wording the stock table, the stock's page and an agent's row all print. */
export function situationLabels(s: SituationSources): SituationLabel[] {
  const lead = new Set(s.needs[0] ? flagCodes(s, s.needs[0]) : []);
  const raised = new Map<SituationCode, Raised>();
  for (const f of s.needs) for (const d of flagDetail(s, f)) for (const code of d.codes) if (d.detail && !raised.has(code)) raised.set(code, d);
  if (s.buyBlockedByFull && !raised.has("BUY_FIRED")) raised.set("BUY_FIRED", { codes: ["BUY_FIRED"], detail: "its analyst holds its limit of stocks", decision: DECISION.ENTER });
  return situationsFor(s).map((code) => {
    const name = SITUATIONS[code].name;
    const r = raised.get(code);
    const detail = r?.detail ?? null;
    return { code, name, detail, text: tag(r?.decision ?? cap(name), detail), lead: lead.has(code) };
  });
}

/** The tags of a stock's situations, each once: one trigger can raise two situations (a review that watches earnings and a filing). */
export function situationTags(s: SituationSources): string[] {
  return [...new Set(situationLabels(s).map((x) => x.text))];
}

const LABELS_THAT_LIST = new Set(["ENTER_NOW", "PROMOTED_DECIDE_TODAY"]);

/**
 * Whether a stock gets a full row on the morning read, as get_stocks decided
 * it before: any work flag (a floor too far is one, even under a fired sale),
 * a buy into a full analyst, the principal's word unanswered, a pinned note, a
 * reached buy level, or a promoted stock. A sale waiting for the principal
 * silences only that sale (computeNeedsAction): the other flags, a note and the
 * rest still list the stock. The read adds book mode and failed prices itself.
 */
export function listsTheStock(s: SituationSources): boolean {
  return (
    s.needs.length > 0 ||
    s.buyBlockedByFull ||
    LABELS_THAT_LIST.has(s.actionability ?? "") ||
    s.status === "PROMOTED"
  );
}

/**
 * The measuring script's tap (scripts/measure-situations.ts): each stock's
 * work-flag input and sources, as get_stocks built them. Nothing in the app
 * sets it.
 */
export const situationsTap: {
  record: ((stock: { thesisId: string; ticker: string; needsInput: NeedsActionInput | null; sources: SituationSources }) => void) | null;
} = { record: null };
