/**
 * The playbooks in full (lib/agent/knowledge/playbooks.ts): when each
 * applies, what confirms a buy, its watch triggers.
 * - playbooks: each of the analyst's. The Writer picks a stock's playbook
 *   from them as it writes (sent only its stock's own, it wrote worse: the
 *   bwxt refresh, 8 runs a side, PR 2's scores).
 * - the_playbook: the stock's own, the one a run deciding on it checks,
 *   without what confirms a buy and what failure looks like (the stock's row
 *   carries those); a stock with none yet gets each of its analyst's in full.
 * - playbook_rules: each playbook's Needs and its own rules (how it adds, a
 *   report, the floor, a flush, after a sale), for the runs that read no
 *   playbook in full (gap g-style-rules-shared).
 * - holding_triggers: the stock's playbook's triggers for a holding, by
 *   reference (H1, H2…), as edit_triggers takes them.
 */
import { holdingTriggersText, playbooksBlock } from "@/lib/agent/knowledge/playbooks";
import { parseTriggersResilient } from "@/lib/agent/triggers/schema";
import { levelSlotOf } from "@/lib/agent/triggers/price-levels";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { getSetup, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import type { ContextRun, Fact } from "./fact";
import { analystOf, thesisOf } from "./rows";

async function playbooksOf(accountId: string, setups: ReturnType<typeof setupsForAnalyst>, cut: "all" | "about" = "all"): Promise<string | null> {
  const { loadPlaybooks } = await import("@/lib/agent/knowledge/load-playbook");
  return playbooksBlock(setups, await loadPlaybooks(accountId), cut) || null;
}

/** Each of the analyst's playbooks. */
async function analystPlaybooks(run: ContextRun, analystId: string): Promise<string | null> {
  const a = await analystOf(run, analystId);
  return a ? playbooksOf(a.accountId, setupsForAnalyst(a.setupIds, a.setupOverrides)) : null;
}

export const playbooks: Fact = {
  thesis: (run) => analystPlaybooks(run, run.subject.analystId),
  analyst: (run) => analystPlaybooks(run, run.subject.analystId),
};

/**
 * A holding's playbook triggers as text, from the stock and its playbook as
 * read: the floor the fill wrote is shown as on, never as a trigger to add.
 * The loader below and the Writer's replay (writerTexts) both write it here.
 */
export function holdingTriggersFor(t: { ticker: string; setupId?: string | null; direction?: string | null; triggers?: unknown }, playbook: string | null, templates: Template[] | null): string {
  if (!t.setupId) return `$${t.ticker} has no playbook.`;
  const floor = (parseTriggersResilient(t.triggers ?? []).triggers as Trigger[]).find((x) => x.action === "EXIT" && levelSlotOf(x, t.direction ?? null) === "FLOOR");
  return holdingTriggersText({ ticker: t.ticker, playbook: playbook ?? t.setupId, templates, floor: floor ? sentenceOf(floor) : null });
}

/** The stock's playbook's holding triggers by reference: those that come with the buy, then those written at the fill. */
export const holdingTriggers: Fact = {
  thesis: async (run) => {
    const [a, t] = await Promise.all([analystOf(run, run.subject.analystId), thesisOf(run, run.subject.thesisId)]);
    if (!a || !t) return null;
    if (!t.setupId) return holdingTriggersFor(t, null, null);
    const { loadPlaybook } = await import("@/lib/agent/knowledge/load-playbook");
    return holdingTriggersFor(t, getSetup(t.setupId, a.setupOverrides)?.name ?? null, await loadPlaybook(a.accountId, t.setupId));
  },
};

/** Each playbook's Needs and rules, a block each, under one heading. */
export function playbookRulesText(setups: readonly Setup[]): string | null {
  if (!setups.length) return null;
  return (setups.length === 1 ? "## The playbook's rules\n" : "## Your playbooks' rules\n") + setups.map((s) => [`${s.id} — ${s.name}`, `Needs: ${s.preconditions.join("; ")}`, ...(s.rules?.length ? [`Its rules: ${s.rules.join("; ")}`] : [])].join("\n")).join("\n\n");
}

/** The analyst's playbooks' rules; on a one-stock run the stock's own playbook's, or each of its analyst's when it has none yet. */
export const playbookRules: Fact = {
  analyst: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? playbookRulesText(setupsForAnalyst(a.setupIds, a.setupOverrides)) : null;
  },
  thesis: async (run) => {
    const [a, t] = await Promise.all([analystOf(run, run.subject.analystId), thesisOf(run, run.subject.thesisId)]);
    if (!a) return null;
    return playbookRulesText(setupsForAnalyst(t?.setupId ? [t.setupId] : a.setupIds, a.setupOverrides));
  },
};

export const thePlaybook: Fact = {
  thesis: async (run) => {
    const [a, t] = await Promise.all([analystOf(run, run.subject.analystId), thesisOf(run, run.subject.thesisId)]);
    if (!a) return null;
    const own = t?.setupId ? setupsForAnalyst([t.setupId], a.setupOverrides) : [];
    // The stock's own playbook leaves its checks to the stock's row, which every one-stock run reads (gap g-playbook-checks-twice).
    return own.length ? playbooksOf(a.accountId, own, "about") : playbooksOf(a.accountId, setupsForAnalyst(a.setupIds, a.setupOverrides));
  },
};
