"use server";

/**
 * Account-level settings — the OWNER-only switches that govern how the
 * account behaves: the four Trade-as-Proposal toggles (require approval
 * for agent-initiated buys / sells, split per environment so PAPER can
 * auto-execute while LIVE requires review) and Buys need a playbook
 * (expert review 4.1), and Use margin; and how long a trade card waits
 * (expert review 1.13). Single chokepoint so future settings land in the
 * same place.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md §6.
 */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { CARD_WAIT_DAYS_DEFAULT, cardWaitDaysProblem } from "@/lib/proposals/card-life";
import { BUY_CHASE_PCT_DEFAULT, buyChasePctProblem } from "@/lib/trading/order-terms";

export interface AccountApprovalSettings {
  requireApprovalBuysLive: boolean;
  requireApprovalSellsLive: boolean;
  requireApprovalBuysPaper: boolean;
  requireApprovalSellsPaper: boolean;
  /** Buys need a playbook (expert review 4.1): on, a buy of a stock with no playbook is refused, whoever places it. */
  buysNeedPlaybook: boolean;
  /** Use margin: off, every buy and add is paid from the account's cash, whoever places it (lib/trading/margin.ts). */
  useMargin: boolean;
}

export type ApprovalToggleField = keyof AccountApprovalSettings;

const DEFAULTS: AccountApprovalSettings = {
  // Mirror the schema defaults — LIVE gated, PAPER auto.
  requireApprovalBuysLive: true,
  requireApprovalSellsLive: true,
  requireApprovalBuysPaper: false,
  requireApprovalSellsPaper: false,
  buysNeedPlaybook: true,
  useMargin: false,
};

const SELECT = {
  requireApprovalBuysLive: true,
  requireApprovalSellsLive: true,
  requireApprovalBuysPaper: true,
  requireApprovalSellsPaper: true,
  buysNeedPlaybook: true,
  useMargin: true,
} as const;

/**
 * Read the current approval toggles for the caller's account. Returns
 * defaults when no membership exists — never throws, so the settings page
 * can render even on partially-broken state.
 */
export async function getAccountApprovalSettings(): Promise<AccountApprovalSettings> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return DEFAULTS;

  const accountId = await getAccountId(user.id);
  if (!accountId) return DEFAULTS;

  const account = await prisma.account.findUnique({ where: { id: accountId }, select: SELECT });
  return {
    requireApprovalBuysLive: account?.requireApprovalBuysLive ?? DEFAULTS.requireApprovalBuysLive,
    requireApprovalSellsLive: account?.requireApprovalSellsLive ?? DEFAULTS.requireApprovalSellsLive,
    requireApprovalBuysPaper: account?.requireApprovalBuysPaper ?? DEFAULTS.requireApprovalBuysPaper,
    requireApprovalSellsPaper: account?.requireApprovalSellsPaper ?? DEFAULTS.requireApprovalSellsPaper,
    buysNeedPlaybook: account?.buysNeedPlaybook ?? DEFAULTS.buysNeedPlaybook,
    useMargin: account?.useMargin ?? DEFAULTS.useMargin,
  };
}

/**
 * Server action — update one of the four approval toggles. OWNER-only.
 * Returns the new state so the client can confirm + render. Throws on
 * unauthorized callers (no session, no membership, VIEWER/EDITOR role).
 *
 * The toggle takes effect on the next agent tool call — currently-in-flight
 * runs use whatever state they read at run-start. Mid-run consistency
 * isn't guaranteed (the next tool call after the flip routes through the
 * new branch); for paper-testing this is fine since runs are short.
 */
export async function setAccountApprovalToggle(input: {
  field: ApprovalToggleField;
  value: boolean;
}): Promise<AccountApprovalSettings> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized");

  const accountId = await getAccountId(user.id);
  if (!accountId) throw new Error("No account");

  const role = await getUserRole(user.id, accountId);
  if (role !== "OWNER") {
    throw new Error("Only the account owner can change approval settings");
  }

  // The browser names the field: only these switches, only true or false.
  if (!Object.keys(DEFAULTS).includes(input.field) || typeof input.value !== "boolean") throw new Error("Unknown approval setting");

  const updated = await prisma.account.update({
    where: { id: accountId },
    data: { [input.field]: input.value },
    select: SELECT,
  });

  // Server-rendered surfaces that show the toggle state (the settings page
  // itself + any future banner) pick up the new value on next paint.
  revalidatePath("/settings");

  return {
    requireApprovalBuysLive: updated.requireApprovalBuysLive,
    requireApprovalSellsLive: updated.requireApprovalSellsLive,
    requireApprovalBuysPaper: updated.requireApprovalBuysPaper,
    requireApprovalSellsPaper: updated.requireApprovalSellsPaper,
    buysNeedPlaybook: updated.buysNeedPlaybook,
    useMargin: updated.useMargin,
  };
}

// ── How a trade card waits (expert review 1.13) ─────────────────────────────

/** The owner's numbers for a trade card: how many trading days it waits for him, and the most a buy may pay over its trigger price (%). */
export interface TradeCardSettings {
  cardWaitDays: number;
  buyChasePct: number;
}

export type TradeCardField = keyof TradeCardSettings;

const CARD_SELECT = { cardWaitDays: true, buyChasePct: true } as const;

/** Why a value can't be saved, by field; null when it can. */
const CARD_PROBLEM: Record<TradeCardField, (v: unknown) => string | null> = {
  cardWaitDays: cardWaitDaysProblem,
  buyChasePct: buyChasePctProblem,
};

export async function getTradeCardSettings(): Promise<TradeCardSettings> {
  const fallback: TradeCardSettings = { cardWaitDays: CARD_WAIT_DAYS_DEFAULT, buyChasePct: BUY_CHASE_PCT_DEFAULT };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fallback;
  const accountId = await getAccountId(user.id);
  if (!accountId) return fallback;
  return (await prisma.account.findUnique({ where: { id: accountId }, select: CARD_SELECT })) ?? fallback;
}

/** Save one of the trade card's numbers. OWNER-only; an impossible value is refused with what to enter instead. */
export async function setTradeCardSetting(input: { field: TradeCardField; value: number }): Promise<{ ok: true; settings: TradeCardSettings } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Unauthorized" };
  const accountId = await getAccountId(user.id);
  if (!accountId) return { ok: false, error: "No account" };
  if ((await getUserRole(user.id, accountId)) !== "OWNER") return { ok: false, error: "Only the account owner can change this." };
  const check = CARD_PROBLEM[input.field];
  if (!check) return { ok: false, error: "Unknown setting" };
  const problem = check(input.value);
  if (problem) return { ok: false, error: problem };
  const settings = await prisma.account.update({ where: { id: accountId }, data: { [input.field]: input.value }, select: CARD_SELECT });
  revalidatePath("/settings");
  return { ok: true, settings };
}
