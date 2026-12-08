/**
 * The owner's settings for a discovery agent (expert review 5.9-9): its
 * switch, the most stocks a run may send, and the analysts it feeds. One row
 * per account and agent (DiscoveryAgentSetting); no row reads as the
 * defaults: Off, 3, none. Read the same way for every discovery agent, by the
 * scheduler (who to run it for), its run (Trial or On, and the limit) and
 * the agent's sheet on the Agents page.
 *
 * Off: it doesn't run. Trial: it runs on its schedule and saves each stock it
 * would have sent as a pick, and sends nothing to research. On: it sends.
 */
import { prisma } from "@/lib/prisma";

export type DiscoveryMode = "OFF" | "TRIAL" | "ON";

export interface DiscoverySetting {
  mode: DiscoveryMode;
  sendsPerRun: number;
  analystIds: string[];
}

export const DISCOVERY_SENDS_DEFAULT = 3;
/** The highest limit the owner can set. */
export const DISCOVERY_SENDS_MAX = 10;

export const DISCOVERY_DEFAULTS: DiscoverySetting = { mode: "OFF", sendsPerRun: DISCOVERY_SENDS_DEFAULT, analystIds: [] };

/** What is wrong with a limit the owner typed, or null. */
export function sendsPerRunProblem(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > DISCOVERY_SENDS_MAX) return `The limit is a whole number from 1 to ${DISCOVERY_SENDS_MAX}.`;
  return null;
}

const SELECT = { agent: true, mode: true, sendsPerRun: true, analystIds: true } as const;

/** One agent's settings in one account: its row, or the defaults. */
export async function discoverySettingFor(accountId: string, agent: string): Promise<DiscoverySetting> {
  const row = await prisma.discoveryAgentSetting.findUnique({ where: { accountId_agent: { accountId, agent } }, select: SELECT });
  return row ? { mode: row.mode, sendsPerRun: row.sendsPerRun, analystIds: row.analystIds } : { ...DISCOVERY_DEFAULTS };
}

/** Every saved setting of one agent, across accounts: who the scheduler runs it for. Off rows are left out. */
export async function discoverySettingsOn(agent: string): Promise<Array<DiscoverySetting & { accountId: string }>> {
  const rows = await prisma.discoveryAgentSetting.findMany({ where: { agent, mode: { not: "OFF" } }, select: { ...SELECT, accountId: true }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => ({ accountId: r.accountId, mode: r.mode, sendsPerRun: r.sendsPerRun, analystIds: r.analystIds }));
}

/** An account's settings for each agent, keyed by the agent's id: the saved rows, the defaults for the rest. */
export async function discoverySettings(accountId: string, agents: readonly string[]): Promise<Record<string, DiscoverySetting>> {
  const rows = await prisma.discoveryAgentSetting.findMany({ where: { accountId, agent: { in: [...agents] } }, select: SELECT });
  return Object.fromEntries(
    agents.map((a) => {
      const r = rows.find((x) => x.agent === a);
      return [a, r ? { mode: r.mode, sendsPerRun: r.sendsPerRun, analystIds: r.analystIds } : { ...DISCOVERY_DEFAULTS }];
    }),
  );
}
