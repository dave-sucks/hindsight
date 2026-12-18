/**
 * get_trades — the trades, one line each (ER-150, PR 3): a trade is one order, a buy, add, trim or sale, whether it
 * waits for the owner or was answered. It replaced list_proposals; the positions, open or sold, are get_positions'
 * (positions design, PR 4), and a position's trades are read here by its id.
 *
 * `stage` is where it stands: the Order's own status (AWAITING_APPROVAL, the default, waiting for the owner; FILLED,
 * REJECTED, EXPIRED, WITHDRAWN and the rest, his answers) or `all`. The filters combine: `intent`, `since` and `until`
 * (the day it was proposed), `ticker`, `position` (its id), `analyst` (name or id) and `playbook` (name or id).
 *
 * The model reads a proposal's line (lib/agent/proposal-line.ts, the same line a replayed case reads); the run page
 * draws the same trades in its one table. It only reads: approving or declining is the owner's, on the card
 * (docs/plans/TRADE_AS_PROPOSAL.md). Their facts are `proposalFactsOf`'s (lib/agent/proposal-facts-load.ts), the
 * loader the replies of the tools that act read too.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import type { ToolContext } from "@/lib/agent/tool-context";
import { ORDER_WITH_ANALYST, proposalFactsOf } from "@/lib/agent/proposal-facts-load";
import {
  ORDER_INTENTS,
  ORDER_STATUSES,
  TRADE_GROUPS,
  dayBound,
  isProposalFacts,
  proposalsHeader,
  proposalsTable,
  proposalsText,
  tradeGroups,
  tradeGroupsHeader,
  tradeGroupsTable,
  tradeGroupsText,
  type ProposalDetail,
  type ProposalFacts,
  type TradeGroup,
  type TradeGroupFacts,
} from "@/lib/agent/proposal-line";
import { NO_SETUP_FITS, setupIndex } from "@/lib/agent/knowledge/setups";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

/** Where a trade stands: an Order's own status, or every proposal. */
export const TRADE_STAGES = [...ORDER_STATUSES, "all"] as const;

const schema = z.object({
  stage: z
    .enum(TRADE_STAGES)
    .optional()
    .describe(
      "Left out: the trades waiting for the owner now (AWAITING_APPROVAL). His answers: FILLED approved and filled, REJECTED declined, EXPIRED let run out, WITHDRAWN taken back by its analyst; all for every proposal.",
    ),
  intent: z
    .enum(ORDER_INTENTS)
    .optional()
    .describe("Only buys (OPEN), adds (ADD), trims (PARTIAL_CLOSE), sales (CLOSE) or moves to another analyst (MOVE)."),
  since: ymd.optional().describe("Proposed on or after this New York date, YYYY-MM-DD."),
  until: ymd.optional().describe("Proposed on or before this New York date, YYYY-MM-DD."),
  ticker: z.string().optional().describe("One stock."),
  position: z.string().optional().describe("One position's trades, by its id (get_positions gives it); at stage all, its buy, adds, trims and sale, and every proposal on it."),
  analyst: z.string().optional().describe("One analyst's trades, by its name or id."),
  playbook: z.string().optional().describe("One playbook's trades, by its name or id; none, the trades on stocks with no playbook."),
  detail: z.enum(["line", "full"]).optional().describe("line (the default): one line each. full: a proposal's reason and how it ended too."),
  group: z
    .enum(TRADE_GROUPS)
    .optional()
    .describe("Totals by analyst, by playbook or by stage (the owner's answer) instead of a line each: how many at each stage, and what the answers made and lost at the price now. With stage all, every proposal in the dates."),
  limit: z.number().int().min(1).max(100).optional().describe("Newest first: default 50."),
});
type Args = z.infer<typeof schema>;

/** The most trades one read totals: far more than a month of proposals. */
export const GROUP_LIMIT = 500;

/** What the screen and the model read of proposals: the line's facts, the header's counts, and the screen's rows. */
interface ProposalsData {
  items: ToolUIItem[];
  status: string;
  proposals: ProposalFacts[];
  more: number;
  /** With group: what the totals are by, and each group's; the proposals themselves aren't kept. */
  group?: TradeGroup;
  groups?: TradeGroupFacts[];
}

type Reply = { summary: string; data: Record<string, unknown>; sources: [] };
/** A reply of one sentence, shown as one line. */
export const said = (text: string): Reply => ({ summary: text, data: { items: [{ kind: "generic" as const, text }] }, sources: [] });

/** An analyst by its name or id on the account; a miss names the analysts there are. */
export async function analystOf(name: string | undefined, accountId: string): Promise<{ id: string | null; name: string | null } | Reply> {
  if (!name?.trim()) return { id: null, name: null };
  const want = name.trim().toLowerCase();
  const all = await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true } });
  const hit = all.find((a) => a.id.toLowerCase() === want || a.name.toLowerCase() === want);
  return hit ?? said(`No analyst of ours is named ${name}. On this account: ${all.map((a) => a.name).join(", ")}.`);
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

export const isReply = (x: unknown): x is Reply => !!x && typeof x === "object" && "summary" in x;

/** The proposals: waiting, answered or every one, a line each. */
async function proposalsRead(args: Args, ctx: ToolContext, analystId: string | null, setupId: string | null) {
    const status = args.stage ?? "AWAITING_APPROVAL";
    const take = args.group ? GROUP_LIMIT : (args.limit ?? 50);
    const since = dayBound(args.since, false);
    const until = dayBound(args.until, true);

    // Order carries userId + positionId but NOT accountId — scope through
    // the position relation. (Getting this wrong is what broke read_database.)
    // A date bound reads when it was proposed: its card's time, else when the order was saved (proposedOn).
    const range = since || until ? { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } : null;
    // A playbook's trades: the orders on its stocks' theses; none's, also an order on no thesis.
    const none = setupId === NO_SETUP_FITS;
    const onTheses = setupId
      ? (await prisma.thesis.findMany({ where: { userId: ctx.userId, ...(none ? { OR: [{ setupId: null }, { setupId }] } : { setupId }) }, select: { id: true } })).map((t) => t.id)
      : null;
    const where = {
      position: {
        accountId: ctx.accountId,
        ...(analystId ? { analystId } : {}),
      },
      ...(status === "all" ? {} : { status }),
      ...(args.intent ? { intent: args.intent } : {}),
      ...(args.ticker ? { symbol: args.ticker.toUpperCase() } : {}),
      ...(args.position ? { positionId: args.position } : {}),
      ...(ctx.runEnvironment ? { environment: ctx.runEnvironment } : {}),
      AND: [
        // A cancel order is no proposal.
        { OR: [{ intent: null }, { intent: { not: "CANCEL" } }] },
        ...(range ? [{ OR: [{ proposedAt: range }, { proposedAt: null, createdAt: range }] }] : []),
        ...(onTheses ? [none ? { OR: [{ thesisId: null }, { thesisId: { in: onTheses } }] } : { thesisId: { in: onTheses } }] : []),
      ],
    };
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: ORDER_WITH_ANALYST,
        orderBy: { createdAt: "desc" },
        take,
      }),
      prisma.order.count({ where }),
    ]);

    const proposals = await proposalFactsOf(orders, ctx);
    const more = Math.max(0, total - proposals.length);

    if (args.group) {
      const groups = tradeGroups(args.group, proposals);
      const header = tradeGroupsHeader({ by: args.group, status, counted: proposals.length, more });
      const items: ToolUIItem[] = [{ kind: "generic", text: header }, ...(groups.length ? [{ kind: "table" as const, ...tradeGroupsTable(groups, args.group) }] : [])];
      const data: ProposalsData = { items, status, proposals: [], more, group: args.group, groups };
      return { summary: header, data, sources: [] as [] };
    }

    const header = proposalsHeader(proposals.length, status, more);
    // The run page's one table, from the same facts and in the same words as the model's lines; how many is its label.
    const items: ToolUIItem[] = proposals.length
      ? [{ kind: "table" as const, ...proposalsTable(proposals) }, ...(more > 0 ? [{ kind: "generic" as const, text: `${more} more not shown.` }] : [])]
      : [{ kind: "generic", text: header }];

    const data: ProposalsData = { items, status, proposals, more };
    return { summary: header, data, sources: [] as [] };
}

export const getTrades = defineTool({
  description:
    "The trades, a buy, add, trim or sale each, one line each. Left out, the ones waiting for the owner now: the stock, side and shares, analyst, the date and price proposed, when it ends, the price now, the move since and the S&P over the same days, and its id. " +
    "A stage reads his answers: the fill's price, and what his answer made or lost in dollars on its shares. A position's trades, by its id; the positions themselves, open or sold, and how each did are get_positions'. " +
    "group gives the totals by analyst, by playbook or by stage instead of a line each. The filters combine. It reads the run's own account (PAPER unless the run is LIVE), and only reads: approving or declining a proposal is the owner's alone.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) =>
    args.group
      ? `Reading the trades' totals by ${args.group}`
      : args.ticker
        ? `Reading the trades on $${args.ticker.toUpperCase()}`
        : (args.stage ?? "AWAITING_APPROVAL") === "AWAITING_APPROVAL"
          ? "Reading the trades waiting for you"
          : "Reading the trades",

  // The model reads the lines; the screen keeps its rows.
  forModel: (result, input) => {
    if (!result.ok) return result;
    const data = result.data as Partial<ProposalsData> | undefined;
    if (data?.group && Array.isArray(data.groups)) {
      return tradeGroupsText({ by: data.group, status: data.status ?? "AWAITING_APPROVAL", counted: data.groups.reduce((n, g) => n + g.trades, 0), more: data.more ?? 0, groups: data.groups });
    }
    if (!data || !Array.isArray(data.proposals) || !data.proposals.every(isProposalFacts)) return result;
    return proposalsText({ proposals: data.proposals, status: data.status ?? "AWAITING_APPROVAL", more: data.more ?? 0 }, (input?.detail ?? "line") as ProposalDetail);
  },

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    const analyst = await analystOf(args.analyst, ctx.accountId);
    if (isReply(analyst)) return analyst;
    const playbook = playbookOf(args.playbook);
    if (isReply(playbook)) return playbook;
    return proposalsRead(args, ctx, analyst.id, playbook.id);
  },
});
