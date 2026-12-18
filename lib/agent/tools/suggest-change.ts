/**
 * suggest_change — a change to the setup, suggested to the owner: one analyst, one playbook, one discovery agent or
 * one of the account's settings pages, today's value, the new one and why. It changes nothing: it is kept on the run
 * as a `suggestion` event (lib/agent/writeups.ts) and shown under the run's write-up on the home page and as its row
 * on the run page, each with a button to where the change is made. An analyst's opens its editor with the change
 * asked, so the editor shows it for the owner to apply; the rest open the page where the owner makes it.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { SUGGESTION_EVENT, type Suggestion } from "@/lib/agent/writeups";
import { analystOf, isReply, said } from "@/lib/agent/tools/get-trades";
import { setupIndex } from "@/lib/agent/knowledge/setups";

/** The account's two settings pages, and what each holds. */
export const ACCOUNT_PAGES = {
  settings: { href: "/settings", label: "Open Settings" },
  triggers: { href: "/settings/triggers", label: "Open Settings → Triggers" },
} as const;

const schema = z.object({
  analyst: z.string().optional().describe("The analyst to change, by its name or id: its strategy, the stocks it may cover, its sizes or its playbooks. The button opens its editor with the change asked."),
  playbook: z.string().optional().describe("The playbook to change, by its name or id: its triggers or its numbers. The button opens it on Settings → Playbook."),
  discovery_agent: z.string().optional().describe("The discovery agent to change, by its name or id: on, on trial or off, the analysts it feeds, or how many a run sends. The button opens the Agents page."),
  account: z
    .enum(["settings", "triggers"])
    .optional()
    .describe("One of the account's settings. settings: the approvals, how long a proposed trade waits, buys need a playbook, margin, the most a buy may pay. triggers: stop when buying, who may loosen a stop, a holding must carry a sale, the account's sell rules and market triggers."),
  now: z.string().min(1).describe("What it is set to now, as you read it: the setting and its value."),
  to: z.string().min(1).describe("What to set it to: the same setting and the new value."),
  why: z.string().min(1).describe("Why, in a sentence or two: the dollars, the weeks it showed in, and the cases against."),
});

/** Where a suggestion opens: the analyst's editor with the change asked, or the page where the owner makes it. */
export function suggestionLink(target: { analystId?: string; playbookId?: string; discovery?: true; account?: keyof typeof ACCOUNT_PAGES }, change: { now: string; to: string; why: string }): { href: string; label: string } {
  if (target.analystId) {
    const ask = `Change this analyst from "${change.now}" to "${change.to}". Why: ${change.why}`;
    return { href: `/analysts/${target.analystId}/edit?message=${encodeURIComponent(ask)}`, label: "Ask its editor for it" };
  }
  if (target.playbookId) return { href: `/settings/playbook?open=${encodeURIComponent(target.playbookId)}`, label: "Open the playbook" };
  if (target.discovery) return { href: "/agents?tab=agents", label: "Open the Agents page" };
  return ACCOUNT_PAGES[target.account ?? "settings"];
}

export const suggestChange = defineTool({
  description:
    "Suggest one change to the setup to the owner: an analyst, a playbook, a discovery agent or one of the account's settings. Name exactly one, what it is set to now, what to set it to, and why. " +
    "It changes nothing: the owner sees it under your write-up on the home page with a button to where the change is made, and makes it or doesn't. Read what is set first (get_analysts, get_playbooks, get_discovery, get_settings): never suggest what is already so.",
  schema,
  ui: "tool-ui" as const,
  progressLabel: () => "Suggesting a change",

  execute: async (args, ctx) => {
    const named = [args.analyst, args.playbook, args.discovery_agent, args.account].filter((x) => x != null && String(x).trim() !== "");
    if (named.length !== 1) return said("Name exactly one thing to change: an analyst, a playbook, a discovery agent or one of the account's settings pages.");

    let target: Parameters<typeof suggestionLink>[0];
    let what: string;
    if (args.analyst) {
      const a = await analystOf(args.analyst, ctx.accountId);
      if (isReply(a)) return a;
      target = { analystId: a.id ?? undefined };
      what = a.name ?? args.analyst;
    } else if (args.playbook) {
      const want = args.playbook.trim().toLowerCase();
      const p = setupIndex().find((x) => x.id.toLowerCase() === want || x.name.toLowerCase() === want);
      if (!p) return said(`No playbook is named ${args.playbook}. The playbooks: ${setupIndex().map((x) => x.name).join(", ")}.`);
      target = { playbookId: p.id };
      what = p.name;
    } else if (args.discovery_agent) {
      // The records import the tools' modules: read them when called.
      const { DISCOVERY_AGENTS } = await import("@/lib/agent/discovery/agents");
      const want = args.discovery_agent.trim().toLowerCase();
      const r = DISCOVERY_AGENTS.find((x) => x.id === want || x.name.toLowerCase() === want);
      if (!r) return said(`No discovery agent is named ${args.discovery_agent}. They are: ${DISCOVERY_AGENTS.map((x) => `${x.name} (${x.id})`).join(", ")}.`);
      target = { discovery: true };
      what = r.name;
    } else {
      target = { account: args.account };
      what = args.account === "triggers" ? "Settings → Triggers" : "Settings";
    }

    const link = suggestionLink(target, args);
    const suggestion: Suggestion = { what, now: args.now.trim(), to: args.to.trim(), why: args.why.trim(), link };
    const title = `${what}: ${suggestion.now} → ${suggestion.to}`;
    await prisma.runEvent.create({ data: { runId: ctx.runId, type: SUGGESTION_EVENT, title, message: suggestion.why, payload: suggestion as unknown as object } });
    const items: ToolUIItem[] = [{ kind: "generic", text: `${title}. Why: ${suggestion.why}`, link }];
    return { summary: `Suggested: ${title}. The owner sees it under your write-up, with a button: ${link.label}.`, data: { items }, sources: [] };
  },
});
