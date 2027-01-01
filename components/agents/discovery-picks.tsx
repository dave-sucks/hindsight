"use client";

/**
 * A discovery agent's picks and how they did (expert review 5.9-11), in its
 * sheet on the Agents page: each stock it picked, on Trial or On, held 5, 20
 * and 60 trading days from the next open against the S&P held the same days
 * (lib/discovery/pick-grades.ts) and against its own industry fund, and a
 * line over them all. The stocks it looked at and turned down are a second
 * slice, graded the same way. How you decide whether an agent on Trial has
 * earned On.
 */

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { ChipTabs, type ChipTabOption } from "@/components/ui/chip-tabs";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { GRADE_HORIZONS, summaryLine, type FundHorizonGrade } from "@/lib/discovery/pick-grades";
import type { AgentPickGrades } from "@/lib/discovery/pick-grades-load";
import { MODE_LABEL } from "./discovery-controls";

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
const tone = (x: number) => (x > 0 ? "text-positive" : x < 0 ? "text-negative" : "text-muted-foreground");
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
type Slice = "picked" | "turnedDown";
const SLICES: ChipTabOption<Slice>[] = [
  { value: "picked", label: "Picked" },
  { value: "turnedDown", label: "Turned down" },
];
const TURNED_DOWN = ["stock turned down", "stocks turned down"] as const;

const pickedDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit", timeZone: "America/New_York" });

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
  const [slice, setSlice] = useState<Slice>("picked");
  if (grades && "error" in grades) return <p className="text-sm text-muted-foreground">Couldn&rsquo;t load its picks. {grades.error}</p>;
  if (!grades || !(grades.picks.length || grades.turnedDown.picks.length))
    return <p className="text-sm text-muted-foreground">No picks yet. Each stock {name} picks on Trial or On shows here, with how it did against the S&amp;P and its industry fund 5, 20 and 60 trading days later, and so does each stock it looked at and turned down.</p>;
  const analystName = (id: string) => analysts.find((a) => a.id === id)?.name ?? "An analyst no longer here";
  const turned = slice === "turnedDown";
  const group = turned ? grades.turnedDown : grades;
  const nouns = turned ? TURNED_DOWN : undefined;
  return (
    <TooltipProvider>
      <div className="flex flex-col gap-3">
        <ChipTabs<Slice> clearable={false} options={SLICES} value={slice} onChange={(v) => v && setSlice(v)} />
        {group.picks.length ? (
          <>
            <p className="text-sm text-muted-foreground tabular-nums">{summaryLine(group.picks.length, group.summary, undefined, nouns)}</p>
            <p className="text-sm text-muted-foreground tabular-nums">{summaryLine(group.picks.length, group.fundSummary, "its industry fund", nouns)}</p>
            <p className="text-xs text-muted-foreground">
              {turned ? "Each is a stock it looked at and did not send, graded as if bought" : "Each is bought"} at the first open after it was saved and held 5, 20 and 60 trading days. Each figure is the stock&rsquo;s return minus the S&amp;P&rsquo;s, or its industry fund&rsquo;s, over the same days. Hover a stock for {turned ? "what the write-up said" : "its brief"}, a figure for both returns.
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{turned ? "Looked at" : "Picked"}</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Analyst</TableHead>
                  <TableHead>Switch</TableHead>
                  <TableHead>Fund</TableHead>
                  {GRADE_HORIZONS.flatMap((h) => [
                    <TableHead key={h}>
                      <div className="text-right">{h}d vs S&amp;P</div>
                    </TableHead>,
                    <TableHead key={`${h}-fund`}>
                      <div className="text-right">{h}d vs fund</div>
                    </TableHead>,
                  ])}
                </TableRow>
              </TableHeader>
              <TableBody>
                {group.picks.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <span className="tabular-nums text-muted-foreground">{pickedDay(p.pickedAt)}</span>
                    </TableCell>
                    <TableCell>
                      <HoverCard>
                        <HoverCardTrigger render={<span className="cursor-help font-medium" />}>{p.ticker}</HoverCardTrigger>
                        <HoverCardContent side="right" align="start">
                          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{turned ? "What the write-up said" : "Its brief"}</span>
                            <p className="whitespace-pre-wrap text-sm">{p.brief.trim() || "Nothing."}</p>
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
                    <TableCell>
                      <span className="text-muted-foreground">{p.fund ?? "Not classified"}</span>
                    </TableCell>
                    {GRADE_HORIZONS.flatMap((h) => [
                      <TableCell key={h}>
                        <Result grade={p.grade.horizons[h]} versus="S&P" />
                      </TableCell>,
                      <TableCell key={`${h}-fund`}>
                        <Result grade={p.vsFund[h]} versus={p.fund ?? "Fund"} />
                      </TableCell>,
                    ])}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {turned ? `Nothing turned down yet. Each stock ${name} looks at and does not send shows here, graded the same way as its picks.` : `No picks yet. Each stock ${name} picks on Trial or On shows here.`}
          </p>
        )}
      </div>
    </TooltipProvider>
  );
}

function Result({ grade, versus }: { grade: FundHorizonGrade; versus: string }) {
  if (grade.status === "no_fund") return <div className="text-right text-muted-foreground">{grade.missing === "classification" ? "Not classified" : "No fund price"}</div>;
  if (grade.status === "no_price") return <div className="text-right text-muted-foreground">No price</div>;
  if (grade.status === "not_yet")
    return <div className="text-right tabular-nums text-muted-foreground">{grade.dueOn ? `Due ${day(grade.dueOn)}` : "Not yet"}</div>;
  return (
    <div className="text-right">
      <Tooltip>
        <TooltipTrigger render={<span className={`cursor-help tabular-nums ${tone(grade.excess)}`} />}>{pct(grade.excess)}</TooltipTrigger>
        <TooltipContent>
          <span className="tabular-nums">
            Stock {pct(grade.ret)} · {versus} {pct(grade.spy)} · sold {day(grade.soldOn)}
          </span>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
