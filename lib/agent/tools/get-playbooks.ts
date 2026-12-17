/**
 * get_playbooks — the playbooks, each as Settings → Playbook shows it: its words and its triggers, in its one text
 * (`playbookText`, lib/agent/knowledge/playbooks.ts), the account's own lines once it has edited them. The one reader of
 * a playbook: the library's playbook topic and the two playbook blocks each read it their own way before.
 *
 * - `names`: those playbooks.
 * - `analyst`: that analyst's playbooks.
 * - `ticker`: an analyst's playbooks, then the stock's own: the analyst asked, else the run's, else the stock's. The
 *   analyst's part reads the same for every stock of that analyst, so it stays cached between runs, and a stock on one
 *   of them is named, not printed twice.
 * - none: every playbook, a line each, with the analysts who trade it.
 *
 * It only reads.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { playbookLine, playbookSections, playbooksHeading, playbooksReply, type PlaybooksReply } from "@/lib/agent/knowledge/playbooks";
import { SETUPS, getSetup, isNamedSetup, playbookTitle, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import { analystOf, analystsOf, isReply, playbookOf, said, type AnalystOf, type Reply } from "@/lib/agent/tools/read-args";

const schema = z.object({
  names: z.array(z.string()).optional().describe("Playbooks by name or id (Base breakout, BASE_BREAKOUT)."),
  analyst: z.string().optional().describe("An analyst's playbooks, by the analyst's name or id."),
  ticker: z.string().optional().describe("A stock's: an analyst's playbooks (the one named, else the run's, else the stock's), then the stock's own."),
});

/** The stock we cover under that ticker on the account: the analyst's when it has one, else the newest held or watched, else the newest. */
async function stockOf(ticker: string, analystId: string | null, ctx: ToolContext) {
  const rows = await prisma.thesis.findMany({
    where: { accountId: ctx.accountId, ticker },
    select: { ticker: true, status: true, setupId: true, researchRun: { select: { agentConfigId: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const mine = analystId ? rows.filter((r) => r.researchRun?.agentConfigId === analystId) : [];
  const live = (rs: typeof rows) => rs.find((r) => r.status === "HOLDING" || r.status === "WATCHING");
  return live(mine) ?? mine[0] ?? live(rows) ?? rows[0] ?? null;
}

/** Every playbook a line, with the analysts who trade it, and how to read one whole. */
function everyPlaybook(analysts: AnalystOf[], overrides: Parameters<typeof setupsForAnalyst>[1]): PlaybooksReply {
  const by = (s: Setup) => analysts.filter((a) => setupsForAnalyst(a.setupIds, overrides).some((x) => x.id === s.id)).map((a) => a.name);
  const traded = (s: Setup) => (by(s).length ? `Traded by ${by(s).join(", ")}.` : "No analyst trades it.");
  const lines = SETUPS.map((s) => `- ${playbookLine(s)} ${traded(s)}`);
  const text = ["## The playbooks", ...lines, "", `Read one whole with names: ["${SETUPS[0].words.name}"].`].join("\n");
  const table: ToolUIItem = { kind: "table", columns: ["Playbook", "What it is", "Analysts"], rows: SETUPS.map((s) => ({ cells: [s.words.name, s.words.about, by(s).join(", ") || "none"] })) };
  return { summary: text, data: { items: [table] }, sources: [] };
}

async function readPlaybooks(args: z.infer<typeof schema>, ctx: ToolContext): Promise<PlaybooksReply | Reply> {
  if (!ctx.accountId) return said("No account in scope.");
  const [overrides, templates] = await Promise.all([loadSetupOverrides(ctx.accountId), loadPlaybooks(ctx.accountId)]);
  const asked = await analystOf(args.analyst, ctx.accountId);
  if (isReply(asked)) return asked;
  const all = asked.id || args.ticker?.trim() || !args.names?.length ? await analystsOf(ctx.accountId) : [];
  const theirs = (a: AnalystOf) => ({ name: a.name, setups: setupsForAnalyst(a.setupIds, overrides) });
  // The analyst asked, else the run's: whose playbooks a stock is read against.
  let analyst = asked.id ? all.find((a) => a.id === asked.id) ?? null : ctx.analystId ? all.find((a) => a.id === ctx.analystId) ?? null : null;
  let stock: { ticker: string; own: Setup | undefined } | null = null;

  if (args.ticker?.trim()) {
    const T = args.ticker.trim().toUpperCase().replace(/^[$]/, "");
    const row = await stockOf(T, analyst?.id ?? null, ctx);
    analyst ??= all.find((x) => x.id === row?.researchRun?.agentConfigId) ?? null;
    if (!row && !analyst) return said(`We have no thesis on $${T}, so it has no analyst or playbook of ours. Read a playbook by its name in names.`);
    stock = { ticker: T, own: row && isNamedSetup(row.setupId) ? getSetup(row.setupId, overrides) : undefined };
  } else if (!asked.id) {
    // With no stock, the run's analyst is read only when asked.
    analyst = null;
  }

  const sections = playbookSections(analyst ? theirs(analyst) : null, stock);

  if (args.names?.length) {
    const found = args.names.map((n) => ({ n, hit: playbookOf(n) }));
    const missed = found.find((f) => isReply(f.hit) || !(f.hit as { id: string | null }).id || !getSetup((f.hit as { id: string }).id, overrides));
    if (missed) return isReply(missed.hit) ? missed.hit : said(`No playbook is named ${missed.n}. The playbooks: ${SETUPS.map(playbookTitle).join(", ")}.`);
    const named = [...new Map(found.map((f) => getSetup((f.hit as { id: string }).id, overrides)!).map((s) => [s.id, s])).values()];
    const printed = new Set(sections.flatMap((sec) => sec.playbooks.map((s) => s.id)));
    const fresh = named.filter((s) => !printed.has(s.id));
    if (fresh.length) sections.push({ heading: playbooksHeading(named), playbooks: fresh });
  }

  if (!sections.length) return everyPlaybook(all, overrides);
  return playbooksReply(sections, templates);
}

export const getPlaybooks = defineTool({
  description:
    "Reads playbooks as Settings → Playbook shows them: each one's words (what it is for, what a buy expects, what qualifies, how to read it, its rules) and its triggers, a line each by its label (W1, H2…) with its reason, and where each chart key comes from. " +
    "Give names for those playbooks, an analyst for its playbooks, or a ticker for an analyst's playbooks and then the stock's own; nothing, for every playbook a line each, with the analysts who trade it. " +
    "A label names a line of the playbook, never a trigger on a stock: a stock's own triggers are get_stocks', and a playbook's record is the positions sold, totalled by playbook.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Knowledge",
  progressLabel: (args) => (args.ticker ? `Reading $${args.ticker.toUpperCase()}'s playbooks` : args.analyst ? `Reading ${args.analyst}'s playbooks` : args.names?.length ? `Reading ${args.names.join(", ")}` : "Reading the playbooks"),
  // The model reads the playbooks' text; the page keeps a row each, with the page it lives on.
  forModel: (result) => (result.ok ? result.summary : result),
  execute: async (args, ctx) => readPlaybooks(args, ctx),
});
