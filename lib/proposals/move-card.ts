/**
 * A move card's words and its JSON, pure, so the Activity feed and the card
 * can read it in the browser (lib/proposals/move.ts stages and approves it).
 */
import { isNamedSetup, SETUPS } from "@/lib/agent/knowledge/setups";

/** The intent, and the side, of a move's order. */
export const MOVE = "MOVE";

/** Where a move goes: the analyst, by id and by name, the one it leaves, and the playbook its proposer would pick there. */
export interface MoveCard {
  toAnalystId: string;
  toAnalyst: string;
  fromAnalyst: string | null;
  /** One of the new analyst's playbooks, or null: the new analyst's Writer decides. */
  setupId: string | null;
}

/** An order's move, read defensively from its JSON column; null on every other order. */
export function moveOf(raw: unknown): MoveCard | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.toAnalystId !== "string" || typeof m.toAnalyst !== "string") return null;
  return {
    toAnalystId: m.toAnalystId,
    toAnalyst: m.toAnalyst,
    fromAnalyst: typeof m.fromAnalyst === "string" ? m.fromAnalyst : null,
    setupId: typeof m.setupId === "string" && isNamedSetup(m.setupId) ? m.setupId : null,
  };
}

const playbookName = (id: string | null) => (id ? (SETUPS.find((s) => s.id === id)?.words.name ?? id) : null);

/** The card in words: "Move MU to Tech Leaders, on the Breakout playbook". Pure. */
export function moveWords(m: MoveCard, ticker: string): string {
  const pb = playbookName(m.setupId);
  return `Move ${ticker} to ${m.toAnalyst}${pb ? `, on the ${pb} playbook` : ""}`;
}

/** What the new analyst's Writer reads first: who moved it, why, and what it decides. Pure. */
export function moveBrief(m: MoveCard, ticker: string, reason: string | null): string {
  const pb = playbookName(m.setupId);
  return [
    `The owner moved $${ticker} to you${m.fromAnalyst ? ` from ${m.fromAnalyst}` : ""} on a proposal they approved.`,
    reason?.trim() ? `The proposal's reason: "${reason.trim()}"` : null,
    `It is yours now. Say which of your playbooks manages the trade we're in, the one whose holding lines fit it, and why.${pb ? ` The proposal named ${pb}.` : ""}`,
    "Its triggers came with it as they were, the floor included.",
  ]
    .filter(Boolean)
    .join(" ");
}

