"use client";

/**
 * The Agents tab: every agent as a row of the homepage's table
 * (components/dashboard/CoverageTable.tsx): its name, its last run, its runs
 * over 30 days, and whether it is enabled, a switch. A row opens the agent's
 * sheet (./AgentSheet.tsx). A discovery agent's switch is the owner's (Off or
 * On here; Trial is set in its sheet and shows beside it); every other
 * agent's is the code's, shown disabled.
 */

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setDiscoverySetting } from "@/lib/actions/discovery-settings.actions";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import { relativeTime } from "@/lib/runs/agent-runs";
import { AgentSheetBody } from "./AgentSheet";
import { isDiscovery, type AgentView, type CatalogRow, type DiscoveryView } from "./types";

export function AgentTable({ agents, context, tools, discovery }: { agents: AgentView[]; context: CatalogRow[]; tools: CatalogRow[]; discovery: DiscoveryView }) {
  const [shown, setShown] = useState<AgentView | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  // Each discovery agent's setting, kept here so a row shows a change made in its sheet, and the sheet one made on the row.
  const [settings, setSettings] = useState<Record<string, DiscoverySetting>>(discovery && "settings" in discovery ? discovery.settings : {});
  const canEdit = !!discovery && "settings" in discovery && discovery.canEdit;

  function flip(a: AgentView, on: boolean) {
    startTransition(async () => {
      const r = await setDiscoverySetting({ agent: a.id, mode: on ? "ON" : "OFF" });
      if (!r.ok) return void toast.error(r.error);
      setSettings((all) => ({ ...all, [a.id]: r.setting }));
      toast.success(on ? `${a.name} is on` : `${a.name} is off`);
    });
  }

  if (!agents.length) return <p className="py-12 text-center text-sm text-muted-foreground">No agents.</p>;
  return (
    <>
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead className="w-28">Last run</TableHead>
            <TableHead className="hidden w-24 text-right md:table-cell">30 days</TableHead>
            <TableHead className="w-28 text-right">Enabled</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {agents.map((a) => {
            const mode = isDiscovery(a) ? (settings[a.id]?.mode ?? "OFF") : null;
            const on = mode ? mode !== "OFF" : a.schedule ? a.schedule.on : true;
            return (
              <TableRow
                key={a.id}
                className="cursor-pointer"
                onClick={() => {
                  setShown(a);
                  setOpen(true);
                }}
              >
                <TableCell className="truncate text-sm font-medium">{a.name}</TableCell>
                <TableCell className="text-sm tabular-nums font-light">{a.runs?.last ? relativeTime(a.runs.last) : "—"}</TableCell>
                <TableCell className="hidden text-right text-sm tabular-nums font-light md:table-cell">{a.runs ? a.runs.count30d : "—"}</TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <span className="inline-flex items-center gap-2">
                    {mode === "TRIAL" ? <Badge variant="muted">Trial</Badge> : null}
                    <Switch
                      checked={on}
                      disabled={!mode || !canEdit || pending}
                      onCheckedChange={(v) => flip(a, v)}
                      aria-label={`${a.name}: enabled`}
                    />
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" size="sm">
          {shown ? (
            <AgentSheetBody
              // Keyed on the agent, so the next one's instructions open at the top, not where the last one was scrolled to.
              key={shown.id}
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
