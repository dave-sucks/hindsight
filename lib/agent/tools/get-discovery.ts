/**
 * get_discovery — the discovery agents and their picks: each agent's job and schedule, the owner's settings for it
 * (On, Trial or Off, the analysts it feeds, how many a run may send) and its picks graded against the S&P 5, 20 and
 * 60 trading days on. The same reads as each agent's sheet on the Agents page (lib/agent/discovery/settings.ts,
 * lib/discovery/pick-grades-load.ts). It reads the run's own book: the picks for its analysts. Only reads.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolUIItem } from "@/lib/agent/tool-result";
import { discoverySettings, type DiscoveryMode, type DiscoverySetting } from "@/lib/agent/discovery/settings";
import { whenItRuns } from "@/lib/agent/engine/schedule";
import { loadPickGrades, type GradedPick } from "@/lib/discovery/pick-grades-load";
import { GRADE_HORIZONS, summarize, summaryLine, type HorizonGrade } from "@/lib/discovery/pick-grades";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { said } from "@/lib/agent/tools/get-trades";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

const schema = z.object({
  agent: z.string().optional().describe("One discovery agent, by its name or id: its line, then its picks a line each. Omitted: every discovery agent, a line each."),
  since: ymd.optional().describe("Picks made on or after this New York date, YYYY-MM-DD."),
  detail: z.enum(["line", "full"]).optional().describe("line (the default): a pick's line. full: each pick's brief too, what the agent saw in it."),
  limit: z.number().int().min(1).max(100).optional().describe("One agent's picks, newest first: default 30."),
});

const MODE_WORDS: Record<DiscoveryMode, string> = {
  OFF: "off",
  TRIAL: "on trial: saves its picks and sends none",
  ON: "on: sends its picks to research",
};

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;

/** A pick at one horizon, in words: "+6.1%, S&P +1.2%", or when it is due. */
export function horizonWords(g: HorizonGrade): string {
  if (g.status === "graded") return `${pct(g.ret)}, S&P ${pct(g.spy)}`;
  if (g.status === "not_yet") return g.dueOn ? `due ${g.dueOn}` : "not yet";
  return "no price";
}

/** A pick's line: the stock, who it was for, when, sent or saved, and each horizon against the S&P. */
export function pickLine(p: GradedPick, analyst: string, detail: "line" | "full" = "line"): string {
  const grades = GRADE_HORIZONS.map((h) => `${h} days ${horizonWords(p.grade.horizons[h])}`).join(" · ");
  const line = `${p.ticker} · for ${analyst} · picked ${etDateOf(new Date(p.pickedAt))} · ${p.mode === "ON" ? "sent to research" : "saved on trial"} · ${grades}`;
  return detail === "full" && p.brief.trim() ? `${line}\n  Brief: ${p.brief.trim().replace(/\s+/g, " ")}` : line;
}

/** An agent's line: its job, its setting, when it runs, whom it feeds, and its picks against the S&P. */
export function discoveryAgentLine(a: { id: string; name: string; does: string; when: string }, s: DiscoverySetting, feeds: readonly string[], picks: readonly GradedPick[]): string {
  const fed = feeds.length ? `feeds ${feeds.join(", ")}` : "feeds no analyst";
  return `${a.name} (${a.id}): ${a.does} · ${MODE_WORDS[s.mode]} · ${a.when} · ${fed} · up to ${s.sendsPerRun} a run · ${summaryLine(picks.length, summarize(picks.map((p) => p.grade)))}`;
}

export const getDiscovery = defineTool({
  description:
    "The discovery agents, which search the market each week for stocks to send an analyst's Writer, and how their picks did. With no agent: each one a line, its job, the owner's setting (on, on trial or off), when it runs, the analysts it feeds, how many a run may send, and its picks against the S&P 5, 20 and 60 trading days on. " +
    "With an agent: its line, then its picks a line each, newest first: the stock, the analyst it was for, the day, sent to research or saved on trial, and each horizon against the S&P. It reads the run's own book (PAPER unless the run is LIVE), and only reads: the settings are the owner's, on the Agents page.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Reading",
  progressLabel: (args) => (args.agent ? `Reading ${args.agent}'s picks` : "Reading the discovery agents"),

  forModel: (result) => (result.ok ? result.summary : result),

  execute: async (args, ctx) => {
    if (!ctx.accountId) return said("No account in scope.");
    // The records import the tools' modules: read them when called, as get_writeups does.
    const { DISCOVERY_AGENTS } = await import("@/lib/agent/discovery/agents");
    const book = ctx.runEnvironment === "LIVE" ? "LIVE" : "PAPER";
    const want = args.agent?.trim().toLowerCase();
    const agents = want ? DISCOVERY_AGENTS.filter((r) => r.id === want || r.name.toLowerCase() === want) : DISCOVERY_AGENTS;
    if (want && !agents.length) return said(`No discovery agent is named ${args.agent}. They are: ${DISCOVERY_AGENTS.map((r) => `${r.name} (${r.id})`).join(", ")}.`);

    const [settings, analysts, grades] = await Promise.all([
      discoverySettings(ctx.accountId, agents.map((r) => r.id)),
      prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true, name: true, tradingEnvironment: true } }),
      loadPickGrades(ctx.accountId),
    ]);
    const inBook = new Map(analysts.filter((a) => (a.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER") === book).map((a) => [a.id, a.name]));
    const nameOf = (id: string) => inBook.get(id) ?? "an analyst no longer here";
    const since = args.since ?? "";
    const picksOf = (agent: string) => (grades[agent]?.picks ?? []).filter((p) => inBook.has(p.analystId) && etDateOf(new Date(p.pickedAt)) >= since);

    const lines = agents.map((r) => {
      const s = settings[r.id];
      return discoveryAgentLine({ id: r.id, name: r.name, does: r.does, when: whenItRuns(r).replace(/\.$/, "") }, s, s.analystIds.filter((id) => inBook.has(id)).map(nameOf), picksOf(r.id));
    });
    const agentsTable: ToolUIItem = {
      kind: "table",
      columns: ["Discovery agent", "Status", "Feeds", "Picks"],
      rows: agents.map((r) => {
        const s = settings[r.id];
        const picks = picksOf(r.id);
        return { cells: [r.name, MODE_WORDS[s.mode], s.analystIds.filter((id) => inBook.has(id)).map(nameOf).join(", ") || "none", summaryLine(picks.length, summarize(picks.map((p) => p.grade)))] };
      }),
    };
    if (!want) return { summary: lines.join("\n"), data: { items: [agentsTable] }, sources: [] };

    const all = picksOf(agents[0].id);
    const shown = all.slice(0, args.limit ?? 30);
    const more = all.length - shown.length;
    const text = [lines[0], ...shown.map((p) => pickLine(p, nameOf(p.analystId), args.detail ?? "line")), ...(more > 0 ? [`${more} more: narrow with since.`] : []), ...(all.length ? [] : ["No picks in this book" + (since ? ` since ${since}.` : ".")])];
    const picksTable: ToolUIItem = {
      kind: "table",
      columns: ["For", "Picked", "Sent", ...GRADE_HORIZONS.map((h) => `${h} days`)],
      rows: shown.map((p) => ({
        ticker: p.ticker,
        cells: [nameOf(p.analystId), etDateOf(new Date(p.pickedAt)), p.mode === "ON" ? "sent" : "trial", ...GRADE_HORIZONS.map((h) => horizonWords(p.grade.horizons[h]))],
      })),
    };
    return { summary: text.join("\n"), data: { items: [agentsTable, ...(shown.length ? [picksTable] : [])] }, sources: [] };
  },
});
