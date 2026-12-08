"use client";

/**
 * A discovery agent's picks and how they did (expert review 5.9-11), in its
 * sheet on the Agents page: each stock it picked, on Trial or On, held 5, 20
 * and 60 trading days from the next open against the S&P held the same days
 * (lib/discovery/pick-grades.ts), and a line over them all. How you decide
 * whether an agent on Trial has earned On.
 */

import { Badge } from "@/components/ui/badge";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { GRADE_HORIZONS, type Horizon, type HorizonGrade, type HorizonSummary } from "@/lib/discovery/pick-grades";
import type { AgentPickGrades } from "@/lib/discovery/pick-grades-load";
import { MODE_LABEL } from "./discovery-controls";

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
const tone = (x: number) => (x > 0 ? "text-positive" : x < 0 ? "text-negative" : "text-muted-foreground");
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const pickedDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit", timeZone: "America/New_York" });

/** The line over every pick: per horizon, how many beat the S&P of those graded, and the average by how much. */
export function summaryLine(count: number, summary: Record<Horizon, HorizonSummary>): string {
  const parts = GRADE_HORIZONS.map((h) => {
    const s = summary[h];
    if (!s.graded) return `${h} days: none graded yet`;
    return `${h} days: ${s.beat} of ${s.graded} beat it, ${pct(s.avgExcess ?? 0)} on average`;
  });
  return `${count} ${count === 1 ? "pick" : "picks"} against the S&P · ${parts.join(" · ")}`;
}

export function DiscoveryPicks({
  name,
  grades,
  analysts,
}: {
  name: string;
  /** This agent's picks, undefined when it has none; an error when they couldn't be read. */
  grades: AgentPickGrades | { error: string } | undefined;
  analysts: Array<{ id: string; name: string }>;
}) {
  if (grades && "error" in grades) return <p className="text-sm text-muted-foreground">Couldn&rsquo;t load its picks. {grades.error}</p>;
  if (!grades || !grades.picks.length)
    return <p className="text-sm text-muted-foreground">No picks yet. Each stock {name} picks on Trial or On shows here, with how it did against the S&amp;P 5, 20 and 60 trading days later.</p>;
  const analystName = (id: string) => analysts.find((a) => a.id === id)?.name ?? "An analyst no longer here";
  return (
    <TooltipProvider>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground tabular-nums">{summaryLine(grades.picks.length, grades.summary)}</p>
        <p className="text-xs text-muted-foreground">Each is bought at the first open after the pick and held 5, 20 and 60 trading days. The figure is the stock&rsquo;s return minus the S&amp;P&rsquo;s over the same days. Hover a stock for its brief, a figure for both returns.</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Picked</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Analyst</TableHead>
              <TableHead>Switch</TableHead>
              {GRADE_HORIZONS.map((h) => (
                <TableHead key={h}>
                  <div className="text-right">{h}d vs S&amp;P</div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {grades.picks.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <span className="tabular-nums text-muted-foreground">{pickedDay(p.pickedAt)}</span>
                </TableCell>
                <TableCell>
                  <HoverCard>
                    <HoverCardTrigger render={<span className="cursor-help font-medium" />}>{p.ticker}</HoverCardTrigger>
                    <HoverCardContent side="right" align="start">
                      <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Its brief</span>
                        <p className="whitespace-pre-wrap text-sm">{p.brief}</p>
                      </div>
                    </HoverCardContent>
                  </HoverCard>
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground">{analystName(p.analystId)}</span>
                </TableCell>
                <TableCell>
                  <Badge variant="muted">{MODE_LABEL[p.mode]}</Badge>
                </TableCell>
                {GRADE_HORIZONS.map((h) => (
                  <TableCell key={h}>
                    <Result grade={p.grade.horizons[h]} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
}

function Result({ grade }: { grade: HorizonGrade }) {
  if (grade.status === "no_price") return <div className="text-right text-muted-foreground">No price</div>;
  if (grade.status === "not_yet")
    return <div className="text-right tabular-nums text-muted-foreground">{grade.dueOn ? `Due ${day(grade.dueOn)}` : "Not yet"}</div>;
  return (
    <div className="text-right">
      <Tooltip>
        <TooltipTrigger render={<span className={`cursor-help tabular-nums ${tone(grade.excess)}`} />}>{pct(grade.excess)}</TooltipTrigger>
        <TooltipContent>
          <span className="tabular-nums">
            Stock {pct(grade.ret)} · S&amp;P {pct(grade.spy)} · sold {day(grade.soldOn)}
          </span>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
