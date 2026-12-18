/**
 * get_settings — the account's own settings, the owner's, as Settings shows them: which trades in the run's book need
 * the owner's approval, how long a proposal waits, the rules every buy follows, how stops may move, and the sell
 * rules and market triggers on Settings → Triggers. An agent checks a suggestion against them, and says when one is
 * the cause of what it found. Only reads: each is the owner's to change.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { accountRules } from "@/lib/agent/triggers/load-levels";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import { said } from "@/lib/agent/tools/get-trades";

const SELECT = {
  id: true,
  requireApprovalBuysLive: true,
  requireApprovalSellsLive: true,
  requireApprovalBuysPaper: true,
  requireApprovalSellsPaper: true,
  cardWaitDays: true,
  buysNeedPlaybook: true,
  useMargin: true,
  buyChasePct: true,
  autoStopOnBuy: true,
  autoStopPct: true,
  agentsOnlyRaiseStops: true,
  holdingMustCarrySale: true,
  triggers: true,
  triggersSeededAt: true,
  marketTriggers: true,
} as const;

export interface AccountSettings {
  id: string;
  requireApprovalBuysLive: boolean;
  requireApprovalSellsLive: boolean;
  requireApprovalBuysPaper: boolean;
  requireApprovalSellsPaper: boolean;
  cardWaitDays: number;
  buysNeedPlaybook: boolean;
  useMargin: boolean;
  buyChasePct: number;
  autoStopOnBuy: boolean;
  autoStopPct: number;
  agentsOnlyRaiseStops: boolean;
  holdingMustCarrySale: boolean;
  triggers: unknown;
  triggersSeededAt: Date | null;
  marketTriggers: unknown;
}

const onOff = (b: boolean) => (b ? "on" : "off");

/** Each setting, in Settings' own words, and its value now, for the run's book. */
export function settingRows(a: AccountSettings, book: "LIVE" | "PAPER"): Array<[string, string]> {
  const live = book === "LIVE";
  return [
    ["Buys need your approval", onOff(live ? a.requireApprovalBuysLive : a.requireApprovalBuysPaper)],
    ["Sales need your approval", onOff(live ? a.requireApprovalSellsLive : a.requireApprovalSellsPaper)],
    ["How long a proposed trade waits for you", `${a.cardWaitDays} trading day${a.cardWaitDays === 1 ? "" : "s"}, to that day's close`],
    ["Buys need a playbook", onOff(a.buysNeedPlaybook)],
    ["Use margin", onOff(a.useMargin)],
    ["Most a buy may pay over its trigger price", `${a.buyChasePct}%`],
    ["Stop when buying", a.autoStopOnBuy ? `on, ${a.autoStopPct}% under the buy` : "off"],
    ["Agents can only tighten a stop or a Stop watching line", onOff(a.agentsOnlyRaiseStops)],
    ["A holding must carry a sale", onOff(a.holdingMustCarrySale)],
  ];
}

/** A stored trigger list as sentences; one that isn't a trigger is left out. */
const sentences = (list: unknown): string[] =>
  (Array.isArray(list) ? list : []).filter((t): t is { action: string; predicate: unknown; trimPct?: number | null } => !!t && typeof t === "object" && typeof (t as { action?: unknown }).action === "string").map((t) => sentenceOf(t));

/** The whole read as the model gets it: the settings, then the sell rules every holding inherits, then the market triggers. */
export function settingsText(a: AccountSettings, book: "LIVE" | "PAPER"): string {
  const rules = sentences(accountRules(a));
  const market = sentences(a.marketTriggers);
  return [
    `The account's settings, the owner's, for the ${book.toLowerCase()} book:`,
    ...settingRows(a, book).map(([k, v]) => `- ${k}: ${v}`),
    "",
    "The account's sell rules, which every holding inherits unless its analyst's Triggers tab or the stock has its own:",
    ...(rules.length ? rules.map((r) => `- ${r}`) : ["- none"]),
    "",
    "The account's market triggers (no stock inherits these):",
    ...(market.length ? market.map((r) => `- ${r}`) : ["- none"]),
  ].join("\n");
}

export const getSettings = defineTool({
  description:
    "The account's own settings, the owner's, as Settings shows them, for the run's book: whether buys and sales need the owner's approval, how many trading days a proposed trade waits, whether a buy needs a playbook, margin, the most a buy pays over its trigger's price, the stop when buying, whether agents can only tighten stops, and whether a holding must carry a sale; " +
    "then the account's sell rules every holding inherits and its market triggers. Each analyst's own settings are get_analysts'. Only reads: every setting is the owner's to change.",
  schema: z.object({}),
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: () => "Reading the account's settings",

  forModel: (result) => (result.ok ? result.summary : result),

  execute: async (_args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    const a = (await prisma.account.findUnique({ where: { id: ctx.accountId }, select: SELECT })) as AccountSettings | null;
    if (!a) return said("No account in scope.");
    const book = ctx.runEnvironment === "LIVE" ? "LIVE" : "PAPER";
    const items: ToolUIItem[] = [
      { kind: "table", columns: ["Setting", "Now"], rows: settingRows(a, book).map(([k, v]) => ({ cells: [k, v] })) },
      ...sentences(accountRules(a)).map((text): ToolUIItem => ({ kind: "generic", text: `Sell rule: ${text}` })),
      ...sentences(a.marketTriggers).map((text): ToolUIItem => ({ kind: "generic", text: `Market trigger: ${text}` })),
    ];
    return { summary: settingsText(a, book), data: { items }, sources: [] };
  },
});
