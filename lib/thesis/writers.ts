/**
 * Who wrote an Activity line: one place for every surface. The agents' read
 * names the writer ("Review by the Portfolio Manager", lib/agent/stock-context.ts)
 * and the Activity tab says it under the line's title ("Reviewed by the
 * Portfolio Manager", components/agent/sheets/thesis-timeline-utils.ts), from
 * the same words. A run's line is its run's agent; a shared note is its
 * author's (the Market Reviewer's news, or yours); your own note is yours.
 * The app's own lines (a fire, a proposal step, an edit with no run) have none.
 */

import { isAppRun } from "@/lib/runs/app-run";

/** A run's agent, by the run's kind, as a sentence names it. */
const BY_RUN: Readonly<Record<string, string>> = {
  MORNING_PLAN: "its analyst",
  INTRADAY_TACTICAL: "its analyst",
  THESIS_WRITER: "the Writer",
  PORTFOLIO_MANAGER: "the Portfolio Manager",
  LOOK_BACK: "the look back",
  PRINCIPAL_CHAT: "the chat",
};

/** What a line carries that says who wrote it. */
export interface WrittenLine {
  type: string;
  runId?: string | null;
  runMode?: string | null;
  /** The analyst whose run wrote it, or the connected app, by name, where the loader read it (the Activity tab's). */
  runAnalyst?: string | null;
  fieldChanges?: unknown;
}

const sharedAuthor = (line: WrittenLine) =>
  (line.fieldChanges as { sharedNote?: { to?: { author?: string } } } | null)?.sharedNote?.to?.author;

/** Who wrote it, as a sentence names it: "its analyst", "the Portfolio Manager", "the Market Reviewer", "you"; null for the app's own lines and a run of a kind with no name here. */
export function writerOf(line: WrittenLine): string | null {
  if (line.type === "SHARED_NOTE") return sharedAuthor(line) === "MARKET_REVIEWER" ? "the Market Reviewer" : "you";
  if (line.type === "NOTE") return "you";
  // A line you made from a screen (your trigger edit, your Stop watching) is marked as yours.
  if ((line.fieldChanges as { source?: { to?: unknown } } | null)?.source?.to === "USER") return "you";
  if (!line.runId) return null;
  return runWriter(line.runMode);
}

/** A run's agent by the run's kind, as a sentence names it ("the Portfolio Manager", "the look back"); null for a kind with no name here. */
export function runWriter(runMode: string | null | undefined): string | null {
  return BY_RUN[runMode ?? ""] ?? null;
}

/** Who wrote it on the screen: an analyst's run by the analyst's name, and a connected app's by the app's, when the line carries it. */
export function writerOnScreen(line: WrittenLine): string | null {
  const who = writerOf(line);
  const named = who === "its analyst" || (who === "the chat" && isAppRun(line.runId ?? ""));
  return named && line.runAnalyst?.trim() ? line.runAnalyst.trim() : who;
}
