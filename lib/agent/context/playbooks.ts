/**
 * The playbooks (lib/agent/knowledge/playbooks.ts), each in its one text
 * (`playbookText`), the same in every run (expert review 1.16-6). What
 * differs is which playbooks a run gets:
 * - the_playbook: the stock's own, in one block, its lines for where the
 *   stock is each marked on the stock or not. A stock with none is told so in a line.
 * - playbooks: the analyst's playbooks in full, each with this analyst's
 *   record on it, for the runs that choose among them (the Writer, discovery).
 *   On a stock, the stock's own is named, with its record: it is in its own
 *   block (the_playbook), read once.
 *
 * Before 1.16-6 five facts each cut the same playbook a different way (the
 * Writer's, a holding's, what a buy looks like, the stock's own and the
 * rules alone): five chances to disagree.
 *
 * Each fact's text is one pure function of what it is read from, so a
 * replay that has those in hand writes it the same way (expert review
 * 2.5-12, run-thesis-writer.ts `writerTexts`).
 */
import { playbooksBlock, stockPlaybookText, type LineOnStock, type PlaybookStock } from "@/lib/agent/knowledge/playbooks";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { getSetup, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import type { ContextRun, Fact } from "./fact";
import { analystOf, thesisOf } from "./rows";

type Templates = ((setupId: string) => Template[]) | null;

/** The analyst's playbooks, each in full; `own`, the stock's, named with its record (it is the_playbook). */
export function analystPlaybooksText(setups: readonly Setup[], templates: Templates, record: Record<string, string> | null, own: string | null = null): string | null {
  return playbooksBlock(setups, templates, record, own) || null;
}

/** The stock's playbook as every one-stock run reads it. */
export function thePlaybookText(stock: PlaybookStock, setup: Setup | null, templates: Templates, onStock?: LineOnStock): string {
  return stockPlaybookText(stock, setup, setup && templates ? templates(setup.id) : null, onStock);
}

const templatesOf = async (accountId: string) => (await import("@/lib/agent/knowledge/load-playbook")).loadPlaybooks(accountId);

/** Each of the analyst's playbooks, with its record; the stock's own named, when the run is on a stock with one. */
async function analystPlaybooks(run: ContextRun, analystId: string, own: string | null): Promise<string | null> {
  const a = await analystOf(run, analystId);
  if (!a) return null;
  const { loadRecordByPlaybook } = await import("@/lib/performance/load-setup-scorecard");
  const [templates, record] = await Promise.all([templatesOf(a.accountId), loadRecordByPlaybook({ accountId: a.accountId, analystId, environment: run.subject.environment })]);
  return analystPlaybooksText(setupsForAnalyst(a.setupIds, a.setupOverrides), templates, record, own);
}

export const playbooks: Fact = {
  thesis: async (run) => analystPlaybooks(run, run.subject.analystId, (await thesisOf(run, run.subject.thesisId))?.setupId ?? null),
  analyst: (run) => analystPlaybooks(run, run.subject.analystId, null),
};

export const thePlaybook: Fact = {
  thesis: async (run) => {
    const [a, t] = await Promise.all([analystOf(run, run.subject.analystId), thesisOf(run, run.subject.thesisId)]);
    if (!a || !t) return null;
    const setup = t.setupId ? (getSetup(t.setupId, a.setupOverrides) ?? null) : null;
    return thePlaybookText({ ticker: t.ticker, held: t.status === "HOLDING", triggers: t.triggers }, setup, setup ? await templatesOf(a.accountId) : null);
  },
};
