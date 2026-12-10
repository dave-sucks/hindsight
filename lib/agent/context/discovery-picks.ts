/**
 * discovery_picks: the hunters' picks, for the look back (docs/plans/TOOLS.md
 * §4). Each discovery agent with picks in the account: its line over every
 * pick it made (`summaryLine`, lib/discovery/pick-grades.ts, the line its
 * sheet on the Agents page shows), then a line for each pick it made in the
 * last 7 days and each whose 5-, 20- or 60-day grade came due in them. As of
 * the run's moment: the picks made by then, graded on the sessions closed by
 * then (loadPickGrades). Reads the database only: the picks and the stored
 * daily prices, no vendor.
 */
import type { Fact } from "./fact";
import { GRADE_HORIZONS, summaryLine, type HorizonGrade } from "@/lib/discovery/pick-grades";
import type { GradedPick } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";

/** How far back "this week" reaches: the 7 days before the run. */
const WEEK_MS = 7 * 86_400_000;

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
const dayOf = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** One horizon of a pick, in words. */
function horizonSaid(h: number, g: HorizonGrade): string {
  if (g.status === "graded") return `${h} days ${pct(g.excess)} vs the S&P (stock ${pct(g.ret)}, S&P ${pct(g.spy)}, to ${dayOf(g.soldOn)})`;
  if (g.status === "not_yet") return `${h} days ${g.dueOn ? `due ${dayOf(g.dueOn)}` : "not yet"}`;
  return `${h} days no price`;
}

/** A pick's line: the stock, the analyst it was for, the day and whether it went to research, and each horizon. */
export function pickLine(p: GradedPick, analyst: string): string {
  const sent = p.mode === "ON" ? "sent to research" : "on Trial, not sent";
  return `- ${p.ticker} for ${analyst}, picked ${dayOf(etDateOf(new Date(p.pickedAt)))}, ${sent}: ${GRADE_HORIZONS.map((h) => horizonSaid(h, p.grade.horizons[h])).join(" · ")}`;
}

/** Made in the window, or a horizon whose session came in it (graded, or due and not yet stored). */
function inWeek(p: GradedPick, now: Date): boolean {
  const from = new Date(now.getTime() - WEEK_MS);
  if (new Date(p.pickedAt) > from) return true;
  const [a, b] = [etDateOf(from), etDateOf(now)];
  return GRADE_HORIZONS.some((h) => {
    const g = p.grade.horizons[h];
    const day = g.status === "graded" ? g.soldOn : g.status === "not_yet" ? g.dueOn : null;
    return day != null && day > a && day <= b;
  });
}

export const discoveryPicks: Fact = {
  account: async (run) => {
    const { loadPickGrades } = await import("@/lib/discovery/pick-grades-load");
    const byAgent = await loadPickGrades(run.subject.accountId, run.now);
    const agents = Object.keys(byAgent);
    if (!agents.length) return "## The hunters' picks\nNo discovery agent has picked a stock yet.";
    const { prisma } = await import("@/lib/prisma");
    const { AGENTS } = await import("@/lib/agent/engine/agents");
    const analystIds = [...new Set(agents.flatMap((a) => byAgent[a].picks.map((p) => p.analystId)))];
    const analysts = new Map((await prisma.agentConfig.findMany({ where: { id: { in: analystIds } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
    const nameOf = (id: string) => AGENTS.find((r) => r.id === id)?.name ?? id;
    const blocks = agents.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((agent) => {
      const { picks, summary } = byAgent[agent];
      const week = picks.filter((p) => inWeek(p, run.now));
      const lines = week.length ? week.map((p) => pickLine(p, analysts.get(p.analystId) ?? "an analyst no longer here")) : ["- None picked or come due in the last 7 days."];
      return [`### ${nameOf(agent)}: ${summaryLine(picks.length, summary)}`, ...lines].join("\n");
    });
    return [
      "## The hunters' picks",
      "Each pick is bought at the first open after it and held 5, 20 and 60 trading days, against the S&P held the same days. Each hunter's line is over all its picks; below it, its picks of the last 7 days and those whose grade came due in them.",
      ...blocks,
    ].join("\n\n");
  },
};
