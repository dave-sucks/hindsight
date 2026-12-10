/**
 * The Agents page's data, as plain shapes the table and the sheet read
 * (./agent-views.ts builds them on the server from each agent's record).
 */
import type { AgentId } from "@/lib/agent/engine/types";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import type { AgentPickGrades } from "@/lib/discovery/pick-grades-load";
import type { RunStats } from "@/lib/runs/agent-runs";

/** One entry of a catalog (a context item or a tool): its name in code, its title and what it is in a line. */
export interface CatalogRow {
  id: string;
  title: string;
  about: string;
}

/** An agent record as plain data, its instructions already read. */
export interface AgentView {
  id: AgentId;
  name: string;
  does: string;
  model: string;
  /** Its one document: the file, the files it imports, and its text as the engine sends it (or why it couldn't be read). */
  instructions: { file: string; imports: string[]; text: string } | { file: string; imports: string[]; error: string } | null;
  /** The context items it is given, by id. */
  context: string[];
  /** The tools it may call, by name, those given after its save included. */
  tools: string[];
  afterSave: string[];
  /** The model provider's own tools, named (its web search). */
  providerTools: string[];
  /** Its line in the schedule, for an agent that runs on a clock. */
  schedule: { when: string; per: "book" | "analyst" | "feeds"; marketDaysOnly: boolean; on: boolean } | null;
  /** When an event starts it, for the rest. */
  runsWhen: string | null;
  messageFrom: string;
  /** The run mode its runs are saved under (lib/runs/agent-runs.ts). */
  runMode: string;
  /** Its runs in this account: the last one and the count over 30 days. None yet: null. */
  runs: RunStats | null;
}

/**
 * The owner's settings for the discovery agents, read for the signed-in
 * account (lib/agent/discovery/settings.ts): each agent's setting by its id,
 * the account's analysts to pick from, whether this user may change them,
 * and each agent's graded picks by its id (lib/discovery/pick-grades-load.ts;
 * an error when only they couldn't be read). An error when the settings
 * couldn't be read; null with no account.
 */
export type DiscoveryView =
  | {
      settings: Record<string, DiscoverySetting>;
      analysts: Array<{ id: string; name: string; enabled: boolean }>;
      canEdit: boolean;
      grades: Record<string, AgentPickGrades> | { error: string };
    }
  | { error: string }
  | null;

/** One agent's graded picks out of the account's, or the error they couldn't be read with. */
export function picksOf(grades: Record<string, AgentPickGrades> | { error: string }, agent: string): AgentPickGrades | { error: string } | undefined {
  if (typeof grades.error === "string") return { error: grades.error };
  return (grades as Record<string, AgentPickGrades>)[agent];
}

/** A discovery agent runs per analyst it feeds; its switch is the owner's. */
export const isDiscovery = (a: AgentView) => a.schedule?.per === "feeds";

/** On, Off or Trial: a discovery agent's is the owner's switch; a scheduled agent's its line; an agent an event starts is on. */
export function stateOf(a: AgentView, settings: Record<string, DiscoverySetting>): "On" | "Off" | "Trial" {
  if (isDiscovery(a)) {
    const mode = settings[a.id]?.mode ?? "OFF";
    return mode === "ON" ? "On" : mode === "TRIAL" ? "Trial" : "Off";
  }
  return a.schedule && !a.schedule.on ? "Off" : "On";
}
