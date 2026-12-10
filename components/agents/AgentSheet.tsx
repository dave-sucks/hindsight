"use client";

/**
 * One agent's sheet, opened from its row on the Agents tab (./AgentTable.tsx).
 * Laid out like the analyst's Settings sheet, with its sections: its runs in
 * this account first, with the way to them (the Runs tab, filtered to it);
 * when it runs (a discovery agent's switch, limit and analysts with it); its
 * instructions in one box; the context and tools it is given (only those);
 * its picks; who writes its message. Read-only: an agent is a code record,
 * so every control shows its state, disabled. The one exception is a
 * discovery agent's schedule: its switch (Off, Trial, On), limit and analysts
 * are the owner's, set here in its sheet (./discovery-controls.tsx), the one
 * place for them.
 */

import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/analysts/config-section";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import { relativeTime } from "@/lib/runs/agent-runs";
import { agentIcon } from "./agent-icons";
import { DiscoveryControls } from "./discovery-controls";
import { DiscoveryPicks } from "./discovery-picks";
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
  /** Closes the sheet: a button that leaves for the Runs tab calls it first. */
  onClose: () => void;
}) {
  const reads = new Set(agent.context);
  const given = new Set(agent.tools);
  const after = new Set(agent.afterSave);
  const Icon = agentIcon(agent.id);
  return (
    <>
      <SheetHeader>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
            <Icon className="size-5 text-muted-foreground" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <SheetTitle>{agent.name}</SheetTitle>
            <SheetDescription>{agent.does}</SheetDescription>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="muted">{agent.model}</Badge>
          {agent.schedule ? <Badge variant="muted">{agent.schedule.when}</Badge> : null}
        </div>
      </SheetHeader>

      <div className="flex flex-col">
        <Section label="Runs">
          <Runs agent={agent} onClose={onClose} />
        </Section>

        <Section label="When it runs">
          <When agent={agent} />
          {isDiscovery(agent) ? <OwnersControls agent={agent} discovery={discovery} setting={setting} onSaved={onSaved} /> : null}
        </Section>

        <Section label="Instructions">
          <Instructions agent={agent} />
        </Section>

        <Section label={`Context · ${context.filter((r) => reads.has(r.id)).length}`}>
          <Catalog rows={context.filter((r) => reads.has(r.id))} />
        </Section>

        <Section label={`Tools · ${tools.filter((r) => given.has(r.id) || after.has(r.id)).length}`}>
          {agent.providerTools.length ? <p className="text-sm text-muted-foreground">Also the model provider&rsquo;s own tool: {agent.providerTools.join(", ")}.</p> : null}
          <Catalog rows={tools.filter((r) => given.has(r.id) || after.has(r.id))} afterSave={after} />
        </Section>

        {isDiscovery(agent) && discovery && "settings" in discovery ? (
          <Section label="Its picks">
            <DiscoveryPicks name={agent.name} grades={picksOf(discovery.grades, agent.id)} analysts={discovery.analysts} />
          </Section>
        ) : null}

        <Section label="Its message">
          <p className="text-sm text-muted-foreground">Sent by: {agent.messageFrom}</p>
        </Section>
      </div>
    </>
  );
}

/** Its runs in this account in a line, and the way to them: the Runs tab, filtered to its runs. */
function Runs({ agent, onClose }: { agent: AgentView; onClose: () => void }) {
  const router = useRouter();
  const r = agent.runs;
  const line = !r?.last
    ? "No runs yet in this account."
    : `${r.count30d} ${r.count30d === 1 ? "run" : "runs"} in the last 30 days · last ${relativeTime(r.last)}`;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground tabular-nums">{line}</p>
      {r?.last ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onClose();
            router.push(`/agents?tab=runs&mode=${agent.runMode}`);
          }}
        >
          See its runs
          <ArrowRight data-icon="inline-end" />
        </Button>
      ) : null}
    </div>
  );
}

function Instructions({ agent }: { agent: AgentView }) {
  const doc = agent.instructions;
  if (!doc) return <p className="text-sm text-muted-foreground">This agent has no instructions file.</p>;
  return (
    <>
      <p className="break-words text-xs text-muted-foreground">
        {doc.file}
        {doc.imports.length ? ` · imports ${doc.imports.join(", ")}` : ""}
      </p>
      {"error" in doc ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn&rsquo;t read its instructions</AlertTitle>
          <AlertDescription>{doc.error}</AlertDescription>
        </Alert>
      ) : (
        <Textarea sizing="rows" rows={22} readOnly value={doc.text} aria-label={`${agent.name}'s instructions`} />
      )}
    </>
  );
}

function When({ agent }: { agent: AgentView }) {
  const s = agent.schedule;
  if (!s) return <p className="text-sm text-muted-foreground">{agent.runsWhen || "Not set."}</p>;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex flex-col">
        <span className="text-sm font-medium">{s.when}</span>
        <span className="text-sm text-muted-foreground">
          One run per {s.per === "book" ? "traded book" : s.per === "feeds" ? "enabled analyst it feeds" : "enabled analyst"}
          {s.marketDaysOnly ? ", on days the market is open" : ""}.{agent.runsWhen ? ` ${agent.runsWhen}` : ""}
        </span>
      </div>
      {s.per === "feeds" ? null : (
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-sm text-muted-foreground">{s.on ? "On" : "Off"}</span>
          <Switch checked={s.on} disabled aria-label={`${agent.name}'s schedule is ${s.on ? "on" : "off"}`} />
        </div>
      )}
    </div>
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

/** The most characters of a code name its badge shows; a longer one ends in an ellipsis, the whole name on hover. */
const CODE_MAX = 24;
const shortCode = (code: string) => (code.length > CODE_MAX ? `${code.slice(0, CODE_MAX - 1)}…` : code);

/** The context items or tools the agent is given: each one checked, its title and its name in code on a line, what it is under them. */
function Catalog({ rows, afterSave }: { rows: CatalogRow[]; afterSave?: Set<string> }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">None.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <Checkbox checked disabled aria-label={`${r.title} is given`} />
            <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{r.title}</span>
            <span title={r.id}>
              <Badge variant="fact" shape="square">
                {shortCode(r.id)}
              </Badge>
            </span>
          </div>
          <p className="pl-7 text-xs font-light text-muted-foreground">
            {r.about}
            {afterSave?.has(r.id) ? " Given after its save." : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
