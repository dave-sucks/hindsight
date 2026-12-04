/**
 * An analyst is saved one way. A new one starts from NEW_ANALYST_DEFAULTS,
 * and Create, the editor's Apply and Settings all send their change through
 * normalizeAnalystPatch, so no door can store a value another would refuse.
 *
 * Pure and safe in the browser: the panel and the card read the defaults.
 */
import { NEW_ANALYST_STOP_PCT } from "@/lib/agent/triggers/stop-cap";
import { normalizeSectors } from "@/lib/universe/canonical";
import { isNamedSetup } from "@/lib/agent/knowledge/setups";
import { MIN_TRADE_SIZE } from "@/lib/agent/position-sizing";

/** A new analyst's numbers. Change them here. */
export const NEW_ANALYST_NUMBERS = { tradeSize: 8000, maxOpenPositions: 5 };

export const NEW_ANALYST_DEFAULTS = {
  ...NEW_ANALYST_NUMBERS,
  directionBias: "LONG" as const,
  holdDurations: ["SWING"] as Array<"DAY" | "SWING" | "POSITION">,
  /** Most in one stock, adds included: twice the trade size, as 0 used to mean (Dec 4, 2026). */
  maxPositionTotal: 16000,
  tradingEnvironment: "PAPER" as const,
  runDaysOfWeek: [1, 2, 3, 4, 5],
  emailAlerts: true,
  /** Its widest stop, % under the buy (expert review 1.12-9); the owner's ceiling is 10% (lib/agent/triggers/stop-cap.ts). */
  autoStopPct: NEW_ANALYST_STOP_PCT,
};

/** A market cap at or above this is the model's "no bound" sentinel. */
const CAP_SENTINEL = 5e12;

/** Tickers as stored: no "$" or spaces, upper case, each once. */
export function normalizeTickers(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const symbols = list.map((t) => {
    const raw = t && typeof t === "object" ? (t as { symbol?: unknown }).symbol : t;
    return String(raw ?? "").replace(/[\s$]/g, "").toUpperCase();
  });
  return Array.from(new Set(symbols.filter(Boolean)));
}

/**
 * What a proposal adds to the watchlist: its names, cleaned and each once,
 * less what the analyst already holds or watches. Create, Apply and the
 * editor's change list all use it, so what the list shows is what is saved.
 */
export function watchlistAdds(proposed: unknown, heldOrWatched: string[]): string[] {
  const have = new Set(heldOrWatched);
  return normalizeTickers(proposed).filter((s) => !have.has(s));
}

/** Each proposed name's reason, by its cleaned ticker (the first one given wins). */
export function watchlistReasons(proposed: unknown): Map<string, string> {
  const reasons = new Map<string, string>();
  for (const item of Array.isArray(proposed) ? proposed : []) {
    const [symbol] = normalizeTickers([item]);
    const reason = item && typeof item === "object" ? (item as { reason?: unknown }).reason : undefined;
    if (symbol && !reasons.has(symbol) && typeof reason === "string" && reason.trim()) reasons.set(symbol, reason);
  }
  return reasons;
}

/** The stored values a change is checked against. */
export interface StoredAnalyst {
  name?: string | null;
  analystPrompt?: string | null;
  tradeSize?: unknown;
  maxPositionTotal?: unknown;
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** A market-cap bound: undefined keeps it; null, 0, a negative or the sentinel clears it. */
function capBound(v: unknown): bigint | null | undefined {
  if (v === undefined) return undefined;
  const n = num(v);
  return n == null || n <= 0 || n >= CAP_SENTINEL ? null : BigInt(Math.round(n));
}

/** The range Max positions holds: at least one stock, and no more than 20 (the form says so). */
export const MAX_OPEN_POSITIONS_RANGE = { min: 1, max: 20 } as const;

/** Why a Max positions value can't be saved, or null: a whole number in the range, never moved to fit. */
export function slotsProblem(value: unknown): string | null {
  const n = num(value);
  const { min, max } = MAX_OPEN_POSITIONS_RANGE;
  return n !== undefined && Number.isInteger(n) && n >= min && n <= max ? null : `Max positions must be a whole number from ${min} to ${max}.`;
}

const MONEY_LABEL = { tradeSize: "Trade size", maxPositionTotal: "Most in one stock" } as const;
export type MoneyField = keyof typeof MONEY_LABEL;

/**
 * Why a money setting can't be saved, or null when it can: a dollar amount of
 * at least $100 (a fat-fingered 0 would make every buy a few dollars). The
 * form shows the reason; nothing is raised, lowered or moved to fit.
 */
export function moneyProblem(field: MoneyField, value: unknown): string | null {
  const n = num(value);
  if (n === undefined || n < MIN_TRADE_SIZE) return `${MONEY_LABEL[field]} must be a dollar amount of at least $${MIN_TRADE_SIZE}.`;
  return null;
}

/**
 * The two money settings, as the owner typed them. A value under $100 is
 * refused with its reason (moneyProblem), never raised. The two are not tied:
 * most in one stock under the trade size stays as typed, and a full buy is
 * capped at it (sizeBuy says so on every buy, and the form says so too).
 */
function moneyFields(patch: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const field of ["tradeSize", "maxPositionTotal"] as const) {
    if (patch[field] === undefined) continue;
    const problem = moneyProblem(field, patch[field]);
    if (problem) throw new Error(problem);
    out[field] = num(patch[field])!;
  }
  return out;
}

/**
 * One change to an analyst, as the columns to write. A field left undefined
 * keeps its value; null clears a market-cap bound. A value the column can't
 * hold is dropped, not refused, and the rest of the change lands; a money
 * setting under $100 (moneyProblem) or a Max positions outside 1 to 20
 * (slotsProblem) is refused with its reason, and nothing lands.
 */
export function normalizeAnalystPatch(_stored: StoredAnalyst, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: string) => patch[k] !== undefined;

  if (text(patch.name)) out.name = text(patch.name);
  if (has("description")) out.description = typeof patch.description === "string" ? patch.description : "";
  // An empty strategy keeps the stored one.
  if (text(patch.analystPrompt)) out.analystPrompt = patch.analystPrompt;
  if (["LONG", "SHORT", "BOTH"].includes(patch.directionBias as string)) out.directionBias = patch.directionBias;
  if (Array.isArray(patch.holdDurations)) {
    const holds = Array.from(new Set(patch.holdDurations.filter((h) => h === "DAY" || h === "SWING" || h === "POSITION")));
    if (holds.length) out.holdDurations = holds;
  }
  if (Array.isArray(patch.setupIds)) {
    out.setupIds = Array.from(new Set(patch.setupIds.filter((v): v is string => typeof v === "string" && isNamedSetup(v))));
  }

  if (Array.isArray(patch.sectors)) out.sectors = normalizeSectors(patch.sectors as string[]);
  for (const k of ["marketCapMin", "marketCapMax"] as const) {
    const bound = capBound(patch[k]);
    if (bound !== undefined) out[k] = bound;
  }
  if (Array.isArray(patch.exclusionList)) out.exclusionList = normalizeTickers(patch.exclusionList);

  if (patch.maxOpenPositions !== undefined) {
    // Refused with its reason, never moved into the range (g-audit-leave).
    const problem = slotsProblem(patch.maxOpenPositions);
    if (problem) throw new Error(problem);
    out.maxOpenPositions = num(patch.maxOpenPositions)!;
  }
  Object.assign(out, moneyFields(patch));

  if (Array.isArray(patch.runDaysOfWeek)) {
    // ISO weekdays, Mon–Fri. Empty is allowed: the cron reads it as every weekday.
    const days = patch.runDaysOfWeek.map((d) => Math.trunc(Number(d))).filter((d) => d >= 1 && d <= 5);
    out.runDaysOfWeek = Array.from(new Set(days)).sort((a, b) => a - b);
  }
  if (typeof patch.emailAlerts === "boolean") out.emailAlerts = patch.emailAlerts;
  return out;
}
