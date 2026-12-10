"use client";

/**
 * One agent's sheet, opened from its row on the Agents tab (./AgentTable.tsx):
 * the analyst's Settings sheet (components/analysts/AnalystConfigSheet.tsx),
 * section for section. Its name and what it does at the top; then Runs (its
 * last run, its runs over 30 days, the way to them); Schedule, a form
 * (Repeats, On, At, Market days only, Enabled) or, for an agent an event
 * starts, the event; a discovery agent's switch, limit and analysts, the
 * owner's, with it; Instructions (the model, then its document); Tools and
 * Context as chips; a discovery agent's picks. An agent is a code record, so
 * every control shows its state, disabled; the discovery controls are the one
 * exception (./discovery-controls.tsx).
 */

import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RowLabel } from "@/components/analysts/AnalystConfigForm";
import { Section } from "@/components/analysts/config-section";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import { relativeTime } from "@/lib/runs/agent-runs";
import { DiscoveryControls, ROWS } from "./discovery-controls";
import { DiscoveryPicks } from "./discovery-picks";
import { scheduleForm } from "./schedule-form";
import { isDiscovery, picksOf, type AgentView, type CatalogRow, type DiscoveryView } from "./types";

export function AgentSheetBody({
  agent,
  context,
  tools,
  discovery,
  setting,
  onSaved,
  onClose,
}: {
  agent: AgentView;
  context: CatalogRow[];
  tools: CatalogRow[];
  discovery: DiscoveryView;
  setting: DiscoverySetting | undefined;
  onSaved: (s: DiscoverySetting) => void;
  /** Closes the sheet: the way to its runs calls it first. */
  onClose: () => void;
}) {
  const reads = new Set(agent.context);
  const given = new Set(agent.tools);
  return (
    <>
      <SheetHeader>
        <SheetTitle>{agent.name}</SheetTitle>
        <SheetDescription>{agent.does}</SheetDescription>
      </SheetHeader>

      <div className="flex flex-col">
        <Section label="Runs">
          <Runs agent={agent} onClose={onClose} />
        </Section>

        <Section label={agent.schedule ? "Schedule" : "Runs when"}>
          <When agent={agent} />
        </Section>

        {isDiscovery(agent) ? (
          <Section label="Discovery">
            <OwnersControls agent={agent} discovery={discovery} setting={setting} onSaved={onSaved} />
          </Section>
        ) : null}

        <Section label="Instructions" tooltip={agent.instructions ? `${agent.instructions.file}${agent.instructions.imports.length ? ` · imports ${agent.instructions.imports.join(", ")}` : ""}` : undefined}>
          <div className={ROWS}>
            <RowLabel label="Model" />
            <div className="justify-self-end">
              <ReadOnlySelect value={agent.model} label={`${agent.name}: model`} />
            </div>
          </div>
          <Instructions agent={agent} />
        </Section>

        <Section label="Tools">
          <Chips rows={tools.filter((r) => given.has(r.id))} extra={agent.providerTools.map((t) => ({ id: t, title: t, about: "The model provider's own tool." }))} />
        </Section>

        <Section label="Context">
          <Chips rows={context.filter((r) => reads.has(r.id))} />
        </Section>

        {isDiscovery(agent) && discovery && "settings" in discovery ? (
          <Section label="Picks">
            <DiscoveryPicks name={agent.name} grades={picksOf(discovery.grades, agent.id)} analysts={discovery.analysts} />
          </Section>
        ) : null}
      </div>
    </>
  );
}

/** A setting that is the code's: the same Select every other row has, showing its value, disabled. */
function ReadOnlySelect({ value, label }: { value: string; label: string }) {
  return (
    <Select items={[{ value, label: value }]} value={value} disabled>
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={value}>{value}</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** Its runs in this account, and the way to them: the Runs tab, filtered to its runs. */
function Runs({ agent, onClose }: { agent: AgentView; onClose: () => void }) {
  const router = useRouter();
  const r = agent.runs;
  return (
    <div className={ROWS}>
      <RowLabel label="Last run" />
      <span className="text-sm tabular-nums">{r?.last ? relativeTime(r.last) : "—"}</span>
      <RowLabel label="Last 30 days" />
      <span className="text-sm tabular-nums">{r ? `${r.count30d} ${r.count30d === 1 ? "run" : "runs"}` : "—"}</span>
      <RowLabel label="History" />
      <Button
        variant="ghost"
        size="xs"
        disabled={!r?.last}
        onClick={() => {
          onClose();
          router.push(`/agents?tab=runs&mode=${agent.runMode}`);
        }}
      >
        Open
        <ArrowUpRight data-icon="inline-end" />
      </Button>
    </div>
  );
}

const REPEATS = ["Daily", "Weekdays", "Weekly", "Monthly"] as const;

/** When it runs, as a schedule form (its line in the schedule: Repeats, On, At) or the event that starts it. */
function When({ agent }: { agent: AgentView }) {
  const s = agent.schedule;
  const name = agent.name;
  if (!s) return <p className="text-sm">{agent.runsWhen || "Not set."}</p>;
  const form = scheduleForm(s.cron);
  return (
    <>
      <div className={ROWS}>
        <RowLabel label="Repeats" />
        <div className="justify-self-end">
          <Tabs value={form.repeats}>
            <TabsList size="sm" aria-label={`${name}: repeats`}>
              {REPEATS.map((r) => (
                <TabsTrigger key={r} value={r} disabled>
                  {r}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        {form.on ? (
          <>
            <RowLabel label="On" />
            <div className="justify-self-end">
              <ReadOnlySelect value={form.on} label={`${name}: on`} />
            </div>
          </>
        ) : null}
        <RowLabel label="At" />
        <div className="flex items-center gap-1.5 justify-self-end">
          <ReadOnlySelect value={form.time} label={`${name}: at`} />
          <ReadOnlySelect value="ET" label={`${name}: time zone`} />
        </div>
        <RowLabel label="Market days only" />
        {/* The div is load-bearing: a Switch renders a hidden input beside itself, which would throw off the grid's even/odd count. */}
        <div className="justify-self-end">
          <Switch checked={s.marketDaysOnly} disabled aria-label={`${name}: market days only`} />
        </div>
        {s.per === "feeds" ? null : (
          <>
            <RowLabel label="Runs for" tooltip={s.per === "book" ? "One run for the whole traded book." : "One run per analyst that isn't paused."} />
            <span className="text-sm">{s.per === "book" ? "The book" : "Each analyst"}</span>
            <RowLabel label="Enabled" />
            <div className="justify-self-end">
              <Switch checked={s.on} disabled aria-label={`${name}: enabled`} />
            </div>
          </>
        )}
      </div>
      {agent.runsWhen ? <p className="text-sm text-muted-foreground">{agent.runsWhen}</p> : null}
    </>
  );
}

/** A discovery agent's switch, limit and analysts: the owner's, in its sheet. */
function OwnersControls({ agent, discovery, setting, onSaved }: { agent: AgentView; discovery: DiscoveryView; setting: DiscoverySetting | undefined; onSaved: (s: DiscoverySetting) => void }) {
  if (!discovery) return <p className="text-sm text-muted-foreground">Its switch, limit and analysts are the account owner&rsquo;s.</p>;
  if ("error" in discovery)
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn&rsquo;t load your settings for it</AlertTitle>
        <AlertDescription>{discovery.error}</AlertDescription>
      </Alert>
    );
  if (!setting) return null;
  return <DiscoveryControls key={agent.id} agent={agent.id} name={agent.name} initial={setting} analysts={discovery.analysts} canEdit={discovery.canEdit} onSaved={onSaved} />;
}

function Instructions({ agent }: { agent: AgentView }) {
  const doc = agent.instructions;
  if (!doc) return <p className="text-sm text-muted-foreground">No instructions file.</p>;
  if ("error" in doc)
    return (
      <Alert variant="destructive">
        <AlertTitle>Couldn&rsquo;t read its instructions</AlertTitle>
        <AlertDescription>{doc.error}</AlertDescription>
      </Alert>
    );
  return <Textarea sizing="rows" rows={14} readOnly defaultValue={doc.text} aria-label={`${agent.name}'s instructions`} />;
}

/** The tools or context items the agent is given, each a chip; what it is, on hover. */
function Chips({ rows, extra = [] }: { rows: CatalogRow[]; extra?: CatalogRow[] }) {
  const all = [...rows, ...extra];
  if (!all.length) return <p className="text-sm text-muted-foreground">None.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {all.map((r) => (
        <Tooltip key={r.id}>
          <TooltipTrigger render={<span />}>
            <Badge variant="secondary">{r.title}</Badge>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs text-xs">{r.about}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
