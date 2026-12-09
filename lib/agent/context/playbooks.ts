/**
 * The playbooks (lib/agent/knowledge/playbooks.ts).
 * - playbooks: each of the analyst's in full, with its watch triggers and
 *   this analyst's record on it. The Writer and the Holding refresh pick a
 *   stock's playbook from them (sent only its stock's own, the Writer wrote
 *   worse: the bwxt refresh, 8 runs a side, PR 2's scores).
 * - holding_playbooks: the same playbooks as a stock we hold reads them,
 *   for the Holding refresh: each one's words, rules and failure, and its
 *   lines for a holding in place of what a buy needs and its watch triggers
 *   (g-holding-none). The stock's own is named there and read in full in
 *   the_playbook, the block after it.
 * - playbook_buys: what a buy on each looks like, a line each, for After
 *   the buy, which says which playbook the buy actually was, and for FDA
 *   dates, which reads the run-up's buying window off its buy.
 * - the_playbook: the stock's own, one block (expert review 2.5-1): what it
 *   is, what a buy needs (on a watch) and its rules, then its lines for where
 *   the stock is, each marked on the stock or not. A stock with none is told so in a line.
 * - playbook_rules: each playbook's Needs and its own rules (how it adds, a
 *   report, the floor, a flush, after a sale), for the morning run, which
 *   reads no playbook in full (gap g-style-rules-shared).
 *
 * Each fact's text is one pure function of what it is read from, so a
 * replay that has those in hand writes it the same way (expert review
 * 2.5-12, run-thesis-writer.ts `writerTexts`).
 */
import { holdingPlaybooksBlock, playbookBuysBlock, playbooksBlock, stockPlaybookText, type LineOnStock, type PlaybookStock } from "@/lib/agent/knowledge/playbooks";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { getSetup, playbookTitle, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import type { ContextRun, Fact } from "./fact";
import { analystOf, thesisOf } from "./rows";

/** The analyst's playbooks as the Writer and the Holding refresh read them. */
export function analystPlaybooksText(setups: readonly Setup[], templates: ((setupId: string) => Template[]) | null, record: Record<string, string> | null): string | null {
  return playbooksBlock(setups, templates, record) || null;
}

/** The analyst's playbooks as the Holding refresh reads them: how each manages a trade we're in. */
export function holdingPlaybooksText(setups: readonly Setup[], templates: ((setupId: string) => Template[]) | null, record: Record<string, string> | null, own: string | null = null): string | null {
  return holdingPlaybooksBlock(setups, templates, record, own) || null;
}

/** What a buy on each of the analyst's playbooks looks like, a line each. */
export function playbookBuysText(setups: readonly Setup[], templates: ((setupId: string) => Template[]) | null): string | null {
  return playbookBuysBlock(setups, templates) || null;
}

/** The stock's playbook as every one-stock run reads it. */
export function thePlaybookText(stock: PlaybookStock, setup: Setup | null, templates: ((setupId: string) => Template[]) | null, onStock?: LineOnStock): string {
  return stockPlaybookText(stock, setup, setup && templates ? templates(setup.id) : null, onStock);
}

/** Each playbook's qualifying facts and rules, a block each, under one heading. */
export function playbookRulesText(setups: readonly Setup[]): string | null {
  if (!setups.length) return null;
  return (setups.length === 1 ? "## The playbook's rules\n" : "## Your playbooks' rules\n") + setups.map((s) => [playbookTitle(s), `What qualifies: ${s.words.qualifies.join("; ")}`, ...(s.words.rules.length ? [`Its rules: ${s.words.rules.join("; ")}`] : [])].join("\n")).join("\n\n");
}

const templatesOf = async (accountId: string) => (await import("@/lib/agent/knowledge/load-playbook")).loadPlaybooks(accountId);

/** Each of the analyst's playbooks, with its record, written by `text`. */
async function analystPlaybooks(run: ContextRun, analystId: string, text: (setups: readonly Setup[], templates: ((setupId: string) => Template[]) | null, record: Record<string, string> | null) => string | null = analystPlaybooksText): Promise<string | null> {
  const a = await analystOf(run, analystId);
  if (!a) return null;
  const { loadRecordByPlaybook } = await import("@/lib/performance/load-setup-scorecard");
  const [templates, record] = await Promise.all([templatesOf(a.accountId), loadRecordByPlaybook({ accountId: a.accountId, analystId, environment: run.subject.environment })]);
  return text(setupsForAnalyst(a.setupIds, a.setupOverrides), templates, record);
}

export const playbooks: Fact = {
  thesis: (run) => analystPlaybooks(run, run.subject.analystId),
  analyst: (run) => analystPlaybooks(run, run.subject.analystId),
};

export const holdingPlaybooks: Fact = {
  // The stock's own playbook is the next block, in full (the_playbook): here it is named.
  thesis: async (run) => {
    const own = (await thesisOf(run, run.subject.thesisId))?.setupId ?? null;
    return analystPlaybooks(run, run.subject.analystId, (setups, templates, record) => holdingPlaybooksText(setups, templates, record, own));
  },
};

/** What a buy on each of the analyst's playbooks looks like: the same for a stock's run and for one about the analyst (FDA dates reads the run-up's buying window off it). */
async function analystPlaybookBuys(run: ContextRun, analystId: string): Promise<string | null> {
  const a = await analystOf(run, analystId);
  return a ? playbookBuysText(setupsForAnalyst(a.setupIds, a.setupOverrides), await templatesOf(a.accountId)) : null;
}

export const playbookBuys: Fact = {
  thesis: (run) => analystPlaybookBuys(run, run.subject.analystId),
  analyst: (run) => analystPlaybookBuys(run, run.subject.analystId),
};

export const thePlaybook: Fact = {
  thesis: async (run) => {
    const [a, t] = await Promise.all([analystOf(run, run.subject.analystId), thesisOf(run, run.subject.thesisId)]);
    if (!a || !t) return null;
    const setup = t.setupId ? (getSetup(t.setupId, a.setupOverrides) ?? null) : null;
    return thePlaybookText({ ticker: t.ticker, held: t.status === "HOLDING", triggers: t.triggers }, setup, setup ? await templatesOf(a.accountId) : null);
  },
};

/** The analyst's playbooks' rules, for a run that reads no playbook in full. */
export const playbookRules: Fact = {
  analyst: async (run) => {
    const a = await analystOf(run, run.subject.analystId);
    return a ? playbookRulesText(setupsForAnalyst(a.setupIds, a.setupOverrides)) : null;
  },
};
