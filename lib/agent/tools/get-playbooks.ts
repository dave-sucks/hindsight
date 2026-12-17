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
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { loadPlaybooks } from "@/lib/agent/knowledge/load-playbook";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { playbookLine, playbookText } from "@/lib/agent/knowledge/playbooks";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { NO_PLAYBOOK, SETUPS, getSetup, isNamedSetup, playbookTitle, setupsForAnalyst, type Setup } from "@/lib/agent/knowledge/setups";
import type { SetupOverrides } from "@/lib/agent/knowledge/setup-overrides";

const schema = z.object({
  names: z.array(z.string()).optional().describe("Playbooks by name or id (Base breakout, BASE_BREAKOUT)."),
  analyst: z.string().optional().describe("An analyst's playbooks, by the analyst's name or id."),
  stock: z.string().optional().describe("A stock's, by ticker: its analyst's playbooks, then the stock's own."),
});

type Reply = { summary: string; data: { items: ToolUIItem[] }; sources: [] };

/** Where the owner reads and edits them. */
const PLAYBOOK_PAGE = { href: "/settings/playbook", label: "Open the playbook" };

const said = (text: string): Reply => ({ summary: text, data: { items: [{ kind: "generic", text }] }, sources: [] });

/** A section of the reply: its heading, then the playbooks in full or a line. */
export interface Section {
  heading: string;
  playbooks: Setup[];
  line?: string;
}

/**
 * The reply's text and rows: each section under its heading, each playbook in its one text, the playbooks a blank
 * line apart. A row per playbook on the page, its text and the page it lives on. Pure.
 */
export function playbooksReply(sections: Section[], templates: ((setupId: string) => Template[]) | null): Reply {
  const text = (s: Setup) => playbookText(s, templates ? templates(s.id) : null);
  const summary = sections.map((sec) => `## ${sec.heading}\n${[...(sec.line ? [sec.line] : []), ...sec.playbooks.map(text)].join("\n\n")}`).join("\n\n");
  const items: ToolUIItem[] = sections.flatMap((sec) => [
    ...(sec.line ? [{ kind: "generic" as const, text: sec.line }] : []),
    ...sec.playbooks.map((s) => ({ kind: "generic" as const, text: text(s), link: PLAYBOOK_PAGE })),
  ]);
  return { summary, data: { items }, sources: [] };
}

/** A playbook by its name or id, any case. */
function playbookNamed(want: string, overrides: SetupOverrides): Setup | undefined {
  const w = want.trim().toLowerCase();
  const hit = SETUPS.find((s) => s.id.toLowerCase() === w || s.words.name.toLowerCase() === w);
  return hit ? getSetup(hit.id, overrides) : undefined;
}

/** An analyst's name in a heading: "Tech Leaders' playbooks", "Quality Bench's playbooks". */
const whose = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

/**
 * The sections of a read by analyst or by stock: the analyst's playbooks, then the stock's own, named when it is among
 * them. A playbook already printed is named, not printed twice. Pure.
 */
export function playbookSections(analyst: { name: string; setups: Setup[] } | null, stock: { ticker: string; own: Setup | undefined } | null): Section[] {
  const sections: Section[] = [];
  const shown = new Set<string>();
  const add = (sec: Section) => {
    const again = sec.playbooks.filter((s) => shown.has(s.id));
    const line = sec.line ?? (again.length ? `${again.map(playbookTitle).join(", ")}, above.` : undefined);
    sections.push({ ...sec, line, playbooks: sec.playbooks.filter((s) => !shown.has(s.id)) });
    for (const s of sec.playbooks) shown.add(s.id);
  };
  if (analyst) add({ heading: `${whose(analyst.name)} playbooks`, playbooks: analyst.setups });
  if (stock) {
    const heading = `$${stock.ticker}'s playbook`;
    if (!stock.own) add({ heading, playbooks: [], line: NO_PLAYBOOK });
    else if (analyst && shown.has(stock.own.id)) add({ heading, playbooks: [], line: `${playbookTitle(stock.own)}, among ${whose(analyst.name)} above.` });
    else add({ heading, playbooks: [stock.own] });
  }
  return sections;
}

/** What a call of get_playbooks says of an analyst's playbooks and a stock's, from the playbooks in hand: for a replay or a test, which have them and not the run. */
export function playbooksText(
  analyst: { name: string; setups: Setup[] } | null,
  stock: { ticker: string; own: Setup | undefined } | null,
  templates: ((setupId: string) => Template[]) | null,
): string {
  return playbooksReply(playbookSections(analyst, stock), templates).summary;
}

/** What a call of get_playbooks says of playbooks read by name, from the playbooks in hand. */
export function namedPlaybooksText(named: Setup[], templates: ((setupId: string) => Template[]) | null): string {
  return playbooksReply([{ heading: playbooksHeading(named), playbooks: named }], templates).summary;
}

const playbooksHeading = (named: Setup[]) => (named.length === 1 ? "The playbook" : "The playbooks");

/** The stock we cover under that ticker: the run's analyst's when it has one, else the newest held or watched, else the newest. */
async function stockOf(ticker: string, ctx: ToolContext) {
  const rows = await prisma.thesis.findMany({
    where: { userId: ctx.userId, ticker },
    select: { ticker: true, status: true, setupId: true, researchRun: { select: { agentConfigId: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const mine = ctx.analystId ? rows.filter((r) => r.researchRun?.agentConfigId === ctx.analystId) : [];
  const live = (rs: typeof rows) => rs.find((r) => r.status === "HOLDING" || r.status === "WATCHING");
  return live(mine) ?? mine[0] ?? live(rows) ?? rows[0] ?? null;
}

async function readPlaybooks(args: z.infer<typeof schema>, ctx: ToolContext): Promise<Reply> {
  const [overrides, templates] = await Promise.all([loadSetupOverrides(ctx.accountId), loadPlaybooks(ctx.accountId)]);
  const analysts = args.analyst?.trim() || args.stock?.trim() ? await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true, name: true, setupIds: true } }) : [];
  const theirs = (a: (typeof analysts)[number]) => ({ name: a.name, setups: setupsForAnalyst(a.setupIds, overrides) });
  let analyst: { name: string; setups: Setup[] } | null = null;
  let stock: { ticker: string; own: Setup | undefined } | null = null;

  if (args.stock?.trim()) {
    const T = args.stock.trim().toUpperCase().replace(/^[$]/, "");
    const row = await stockOf(T, ctx);
    if (!row) return said(`We have no thesis on $${T}, so it has no analyst or playbook of ours. Read a playbook by its name in names.`);
    const a = analysts.find((x) => x.id === row.researchRun?.agentConfigId);
    if (a) analyst = theirs(a);
    stock = { ticker: T, own: isNamedSetup(row.setupId) ? getSetup(row.setupId, overrides) : undefined };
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
    const table: ToolUIItem = { kind: "table", columns: ["Playbook", "What it is"], rows: SETUPS.map((s) => ({ cells: [s.words.name, s.words.about] })) };
    return { summary: text, data: { items: [table] }, sources: [] };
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
