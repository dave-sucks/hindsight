/**
 * A connected app's day (ChatGPT, Claude, over MCP): the one run that holds every call the app made that New York day.
 * It is a chat's run, as the owner's chat with no analyst pinned opens one, but the app's own conversation is not ours
 * to see, so our chat never lists it or goes on with it. It shows with the runs, and its page only reads.
 * Pure: the run is opened and written in lib/mcp/day-run.ts.
 */
import { etDateOf } from "@/lib/market-data/intraday-window";
import { READ_ONLY_RUN_MODES } from "./modes";

/** An app's day is known by its id: a minted id starts with "c". */
const PREFIX = "app-";

/** Prisma's filter for them: `where: APP_RUNS`, or `NOT: APP_RUNS`. */
export const APP_RUNS = { id: { startsWith: PREFIX } };

export const isAppRun = (runId: string): boolean => runId.startsWith(PREFIX);

/** One id per connection, account, book and New York day, so calls that arrive together find the same run. */
export function appRunId(caller: { connectionId: string; accountId: string; environment: "PAPER" | "LIVE" }, now: Date): string {
  return `${PREFIX}${etDateOf(now)}-${caller.environment.toLowerCase()}-${caller.connectionId}-${caller.accountId}`;
}

/** The app a run's calls came from, by name ("ChatGPT"), or null for any other run. */
export function appOf(run: { id: string; parameters?: unknown }): string | null {
  if (!isAppRun(run.id)) return null;
  const app = (run.parameters as { app?: unknown } | null)?.app;
  return typeof app === "string" && app ? app : "A connected app";
}

/** "ChatGPT · Dec 28": the app and the day, or null for any other run. */
export function appRunName(run: { id: string; parameters?: unknown }): string | null {
  const app = appOf(run);
  if (!app) return null;
  const day = new Date(`${run.id.slice(PREFIX.length, PREFIX.length + 10)}T00:00:00Z`);
  return `${app} · ${day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

/** A run whose page has no message box, and whose messages the agent route refuses. */
export const takesNoMessages = (run: { id: string; mode: string }): boolean => READ_ONLY_RUN_MODES.has(run.mode) || isAppRun(run.id);
