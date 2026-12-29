/**
 * get_playbooks — the playbooks, each as Settings → Playbook shows it: its words and its triggers, in its one text
 * (`playbookText`, lib/agent/knowledge/playbooks.ts), the account's own lines once it has edited them. The one reader of
 * a playbook: the library's playbook topic and the two playbook blocks each read it their own way before.
 *
 * - `names`: those playbooks.
 * - `analyst`: that analyst's playbooks.
 * - `stock`: its analyst's playbooks, then the stock's own: the analyst's part reads the same for every stock of that
 *   analyst, so it stays cached between runs, and a stock on one of them is named, not printed twice.
 * - none: every playbook, a line each.
 *
 * It only reads.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { playbookLine, playbookSections, playbooksHeading, playbooksReply, playbooksTable, type PlaybooksReply } from "@/lib/agent/knowledge/playbooks";
import { SETUPS, getSetup, isNamedSetup, playbookTitle, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";

const schema = z.object({
  names: z.array(z.string()).optional().describe("Playbooks by name or id (Base breakout, BASE_BREAKOUT)."),
  analyst: z.string().optional().describe("An analyst's playbooks, by the analyst's name or id."),
  stock: z.string().optional().describe("A stock's, by ticker: its analyst's playbooks, then the stock's own."),
});

const said = (text: string): PlaybooksReply => ({ summary: text, data: { items: [{ kind: "generic", text }] }, sources: [] });

/** A playbook by its name or id, any case. */
function playbookNamed(want: string, overrides: SetupOverrides): Setup | undefined {
  const w = want.trim().toLowerCase();
  const hit = SETUPS.find((s) => s.id.toLowerCase() === w || s.words.name.toLowerCase() === w);
  return hit ? getSetup(hit.id, overrides) : undefined;
}

/** The stock we cover under that ticker, in the run's book: the run's analyst's when it has one, else the newest held or watched, else the newest. */
async function stockOf(ticker: string, ctx: ToolContext) {
  const read = (book: object) => prisma.thesis.findMany({
    where: { userId: ctx.userId, ticker, ...book },
    select: { ticker: true, status: true, setupId: true, researchRun: { select: { agentConfigId: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const inOurs = await read(inBook(ctx.runEnvironment));
  // The chat covers both books, so it looks in the other when this one has none.
  const rows = inOurs.length || ctx.runMode !== "PRINCIPAL_CHAT" ? inOurs : await read({});
  const mine = ctx.analystId ? rows.filter((r) => r.researchRun?.agentConfigId === ctx.analystId) : [];
  const live = (rs: typeof rows) => rs.find((r) => r.status === "HOLDING" || r.status === "WATCHING");
  return live(mine) ?? mine[0] ?? live(rows) ?? rows[0] ?? null;
}

async function readPlaybooks(args: z.infer<typeof schema>, ctx: ToolContext): Promise<PlaybooksReply> {
  const [overrides, templates] = await Promise.all([loadSetupOverrides(ctx.accountId), loadPlaybooks(ctx.accountId)]);
  const analysts = args.analyst?.trim() || args.stock?.trim() ? await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true, name: true, setupIds: true } }) : [];
  const theirs = (a: (typeof analysts)[number]) => ({ name: a.name, setups: setupsForAnalyst(a.setupIds, overrides) });
  let analyst: { name: string; setups: Setup[] } | null = null;
  let stock: { ticker: string; own: Setup | undefined } | null = null;

  if (args.stock?.trim()) {
    const T = args.stock.trim().toUpperCase().replace(/^[$]/, "");
    const row = await stockOf(T, ctx);
    const a = analysts.find((x) => x.id === (row ? row.researchRun?.agentConfigId : ctx.analystId));
    if (!row && !a) return said(`We have no thesis on $${T}, so it has no analyst or playbook of ours. Read a playbook by its name in names.`);
    if (a) analyst = theirs(a);
    stock = { ticker: T, own: row && isNamedSetup(row.setupId) ? getSetup(row.setupId, overrides) : undefined };
  }

  if (args.analyst?.trim() && !analyst) {
    const want = args.analyst.trim().toLowerCase();
    const a = analysts.find((x) => x.id.toLowerCase() === want || x.name.toLowerCase() === want);
    if (!a) return said(`No analyst of ours is named ${args.analyst}. The analysts: ${analysts.map((x) => x.name).join(", ") || "none"}.`);
    analyst = theirs(a);
  }

  const sections = playbookSections(analyst, stock);

  if (args.names?.length) {
    const found = args.names.map((n) => ({ n, s: playbookNamed(n, overrides) }));
    const unknown = found.filter((f) => !f.s).map((f) => f.n);
    if (unknown.length) return said(`No playbook is named ${unknown.join(", ")}. The playbooks: ${SETUPS.map(playbookTitle).join(", ")}.`);
    const named = [...new Map(found.map((f) => [f.s!.id, f.s!])).values()];
    const printed = new Set(sections.flatMap((sec) => sec.playbooks.map((s) => s.id)));
    const fresh = named.filter((s) => !printed.has(s.id));
    if (fresh.length) sections.push({ heading: playbooksHeading(named), playbooks: fresh });
  }

  if (!sections.length) {
    const lines = SETUPS.map((s) => `- ${playbookLine(s)}`);
    const text = ["## The playbooks", ...lines].join("\n");
    return { summary: text, data: { items: [playbooksTable(SETUPS)] }, sources: [] };
  }
  return playbooksReply(sections, templates);
}

export const getPlaybooks = defineTool({
  description:
    "Reads playbooks as Settings → Playbook shows them: each one's words (what it is for, what a buy expects, what qualifies, how to read it, its rules) and its triggers, a line each by its label (W1, H2…) with its reason, and where each chart key comes from. " +
    "Give names for those playbooks, an analyst for its playbooks, or a stock for its analyst's playbooks and then the stock's own; nothing, for every playbook a line each. " +
    "A label names a line of the playbook, never a trigger on a stock: a stock's triggers have their own ids.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Knowledge",
  progressLabel: (args) => (args.stock ? `Reading $${args.stock.toUpperCase()}'s playbooks` : args.analyst ? `Reading ${args.analyst}'s playbooks` : args.names?.length ? `Reading ${args.names.join(", ")}` : "Reading the playbooks"),
  // The model reads the playbooks' text; the page keeps a row each, with the page it lives on.
  forModel: (result) => (result.ok ? result.summary : result),
  execute: async (args, ctx) => readPlaybooks(args, ctx),
});
