"use client";

/**
 * The Agents tab: every agent as a row, in the homepage table's style
 * (components/dashboard/CoverageTable.tsx): its icon and name with what it
 * does under them, when it runs, its last run, its runs over 30 days, its
 * model, and whether it is on. A row opens the agent's sheet
 * (./AgentSheet.tsx). A phone shows the name and the state; the rest is a
 * desktop column.
 */

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import { relativeTime } from "@/lib/runs/agent-runs";
import { cn } from "@/lib/utils";
import { agentIcon } from "./agent-icons";
import { AgentSheetBody } from "./AgentSheet";
import { stateOf, type AgentView, type CatalogRow, type DiscoveryView } from "./types";

export function AgentTable({ agents, context, tools, discovery }: { agents: AgentView[]; context: CatalogRow[]; tools: CatalogRow[]; discovery: DiscoveryView }) {
  const [shown, setShown] = useState<AgentView | null>(null);
  const [open, setOpen] = useState(false);
  // Each discovery agent's setting, kept here so a row shows a change made in its sheet.
  const [settings, setSettings] = useState<Record<string, DiscoverySetting>>(discovery && "settings" in discovery ? discovery.settings : {});

  if (!agents.length) return <p className="py-12 text-center text-sm text-muted-foreground">No agents.</p>;
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Name</TableHead>
            <TableHead className="hidden md:table-cell">Runs when</TableHead>
            <TableHead className="hidden w-28 md:table-cell">Last run</TableHead>
            <TableHead className="hidden w-16 text-right md:table-cell">30d</TableHead>
            <TableHead className="hidden w-40 md:table-cell">Model</TableHead>
            <TableHead className="w-20 text-right">State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {agents.map((a) => {
            const Icon = agentIcon(a.id);
            const state = stateOf(a, settings);
            return (
              <TableRow
                key={a.id}
                className="cursor-pointer"
                onClick={() => {
                  setShown(a);
                  setOpen(true);
                }}
              >
                <TableCell className="max-w-0 min-w-56">
                  <div className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Icon className="size-4 text-muted-foreground" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-foreground">{a.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{a.does}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden max-w-0 md:table-cell">
                  <span className="block truncate text-sm text-muted-foreground">{a.schedule?.when ?? a.runsWhen ?? "—"}</span>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground tabular-nums md:table-cell">{a.runs?.last ? relativeTime(a.runs.last) : "—"}</TableCell>
                <TableCell className="hidden text-right text-sm text-muted-foreground tabular-nums md:table-cell">{a.runs ? a.runs.count30d : "—"}</TableCell>
                <TableCell className="hidden md:table-cell">
                  <Badge variant="muted">{a.model}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <span className={cn("inline-flex items-center gap-1.5 text-sm", state === "Off" ? "text-muted-foreground" : "text-foreground")}>
                    <span className={cn("size-1.5 rounded-full", state === "Off" ? "bg-muted-foreground/40" : "bg-foreground")} />
                    {state}
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" size="lg">
          {shown ? (
            <AgentSheetBody
              agent={shown}
              context={context}
              tools={tools}
              discovery={discovery}
              setting={settings[shown.id]}
              onSaved={(s) => setSettings((all) => ({ ...all, [shown.id]: s }))}
              onClose={() => setOpen(false)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
