/**
 * The arguments the reads share, each resolved one way for every read that takes it (get_trades, get_positions,
 * get_playbooks): an analyst by its name or id, a playbook by its name or id, and the one-sentence reply a miss gets,
 * naming what there is.
 */
import { prisma } from "@/lib/prisma";
import { NO_SETUP_FITS, setupIndex } from "@/lib/agent/knowledge/setups";

export type Reply = { summary: string; data: Record<string, unknown>; sources: [] };
/** A reply of one sentence, shown as one line. */
export const said = (text: string): Reply => ({ summary: text, data: { items: [{ kind: "generic" as const, text }] }, sources: [] });

export const isReply = (x: unknown): x is Reply => !!x && typeof x === "object" && "summary" in x;

/** An analyst of the account, with its playbooks. */
export interface AnalystOf {
  id: string;
  name: string;
  setupIds: string[];
}

/** The account's analysts. */
export function analystsOf(accountId: string): Promise<AnalystOf[]> {
  return prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true, setupIds: true } });
}

/** An analyst by its name or id on the account; a miss names the analysts there are. */
export async function analystOf(name: string | undefined, accountId: string): Promise<AnalystOf | { id: null; name: null } | Reply> {
  if (!name?.trim()) return { id: null, name: null };
  const want = name.trim().toLowerCase();
  const all = await analystsOf(accountId);
  const hit = all.find((a) => a.id.toLowerCase() === want || a.name.toLowerCase() === want);
  return hit ?? said(`No analyst of ours is named ${name}. On this account: ${all.map((a) => a.name).join(", ") || "none"}.`);
}

/** A playbook by its name or id, or none (`NO_SETUP_FITS`); a miss names the playbooks there are. */
export function playbookOf(name: string | undefined): { id: string | null } | Reply {
  if (!name?.trim()) return { id: null };
  const want = name.trim().toLowerCase();
  if (want === "none") return { id: NO_SETUP_FITS };
  const hit = setupIndex().find((p) => p.id.toLowerCase() === want || p.name.toLowerCase() === want);
  return hit ? { id: hit.id } : said(`No playbook is named ${name}. The playbooks: ${setupIndex().map((p) => p.name).join(", ")}; or none.`);
}

/** A stock's playbook is the one asked. None is a stock never filed under one, or filed under none fits: its row says "none" for both. */
export function isPlaybook(setupId: string | null | undefined, asked: string): boolean {
  const id = (setupId ?? "").toUpperCase();
  return asked === NO_SETUP_FITS ? !id || id === NO_SETUP_FITS : id === asked;
}
