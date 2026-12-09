"use client";

/**
 * The Agents page's grid and the sheet behind each card (./agents-page.tsx
 * builds the data from the records). The sheet is laid out like the analyst's
 * Settings sheet, with its sections: when it runs first (a discovery agent's
 * switch, limit and analysts with it), the agent's instructions in one box,
 * the context and tools it is given (only those; the rest of the catalog is
 * left out until an agent's can be changed here), its picks and who writes
 * its message. Read-only: an agent is a code record, so every control shows
 * its state, disabled. The one exception is a discovery agent's schedule: its
 * switch (Off, Trial, On), limit and analysts are the owner's, set here in its
 * sheet (./discovery-controls.tsx), the one place for them.
 */

import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/analysts/config-section";
import type { DiscoverySetting } from "@/lib/agent/discovery/settings";
import type { AgentPickGrades } from "@/lib/discovery/pick-grades-load";
import { DiscoveryControls, MODE_LABEL } from "./discovery-controls";
import { DiscoveryPicks } from "./discovery-picks";

/** One entry of a catalog (a context item or a tool): its name in code, its title and what it is in a line. */
export interface CatalogRow {
  id: string;
  title: string;
  about: string;
}

/** An agent record as plain data, its instructions already read. */
export interface AgentView {
  id: string;
  name: string;
  does: string;
  model: string;
  /** Its one document: the file, the files it imports, and its text as the engine sends it (or why it couldn't be read). */
  instructions: { file: string; imports: string[]; text: string } | { file: string; imports: string[]; error: string } | null;
  /** The context items it is given, by id. */
  context: string[];
  /** The tools it may call, by name, those given after its save included. */
  tools: string[];
  afterSave: string[];
  /** The model provider's own tools, named (its web search). */
  providerTools: string[];
  /** Its line in the schedule, for an agent that runs on a clock. */
  schedule: { when: string; per: "book" | "analyst" | "feeds"; marketDaysOnly: boolean; on: boolean } | null;
  /** When an event starts it, for the rest. */
  runsWhen: string | null;
  messageFrom: string;
}

/**
 * The owner's settings for the discovery agents, read for the signed-in
 * account (lib/agent/discovery/settings.ts): each agent's setting by its id,
 * the account's analysts to pick from, whether this user may change them,
 * and each agent's graded picks by its id (lib/discovery/pick-grades-load.ts;
 * an error when only they couldn't be read). An error when the settings
 * couldn't be read; null with no account.
 */
export type DiscoveryView =
  | {
      settings: Record<string, DiscoverySetting>;
      analysts: Array<{ id: string; name: string; enabled: boolean }>;
      canEdit: boolean;
      grades: Record<string, AgentPickGrades> | { error: string };
    }
  | { error: string }
  | null;

/** One agent's graded picks out of the account's, or the error they couldn't be read with. */
function picksOf(grades: Record<string, AgentPickGrades> | { error: string }, agent: string): AgentPickGrades | { error: string } | undefined {
  if (typeof grades.error === "string") return { error: grades.error };
  return (grades as Record<string, AgentPickGrades>)[agent];
}

/** A discovery agent runs per analyst it feeds; its switch is the owner's. */
const isDiscovery = (a: AgentView) => a.schedule?.per === "feeds";

export function AgentGrid({ agents, context, tools, discovery }: { agents: AgentView[]; context: CatalogRow[]; tools: CatalogRow[]; discovery: DiscoveryView }) {
  const [shown, setShown] = useState<AgentView | null>(null);
  const [open, setOpen] = useState(false);
  // Each discovery agent's setting, kept here so a card shows a change made in its sheet.
  const [settings, setSettings] = useState<Record<string, DiscoverySetting>>(discovery && "settings" in discovery ? discovery.settings : {});
  const whenShort = (a: AgentView) => {
    if (!a.schedule) return a.runsWhen ?? "";
    const mode = isDiscovery(a) ? settings[a.id]?.mode : null;
    return `${a.schedule.when}${mode ? ` · ${MODE_LABEL[mode]}` : isDiscovery(a) || a.schedule.on ? "" : " · Off"}`;
  };
  if (!agents.length) return <p className="text-sm text-muted-foreground">No agents.</p>;
  return (
    <>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((a) => (
          <li key={a.id} className="grid">
            <button
              type="button"
              onClick={() => {
                setShown(a);
                setOpen(true);
              }}
              className="grid rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Card>
                <CardHeader>
                  <CardTitle>{a.name}</CardTitle>
                  <CardDescription>{a.does}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-xs text-muted-foreground">{whenShort(a)}</p>
                    <Badge variant="muted">{a.model}</Badge>
                  </div>
                </CardContent>
              </Card>
            </button>
          </li>
        ))}
      </ul>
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
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function AgentSheetBody({
  agent,
  context,
  tools,
  discovery,
  setting,
  onSaved,
}: {
  agent: AgentView;
  context: CatalogRow[];
  tools: CatalogRow[];
  discovery: DiscoveryView;
  setting: DiscoverySetting | undefined;
  onSaved: (s: DiscoverySetting) => void;
}) {
  const reads = new Set(agent.context);
  const given = new Set(agent.tools);
  const after = new Set(agent.afterSave);
  return (
    <>
      <SheetHeader>
        <SheetTitle>{agent.name}</SheetTitle>
        <SheetDescription>{agent.does}</SheetDescription>
        <Badge variant="muted">{agent.model}</Badge>
      </SheetHeader>

      <div className="flex flex-col">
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
            <DiscoveryPicks
              name={agent.name}
              grades={picksOf(discovery.grades, agent.id)}
              analysts={discovery.analysts}
            />
          </Section>
        ) : null}

        <Section label="Its message">
          <p className="text-sm text-muted-foreground">Sent by: {agent.messageFrom}</p>
        </Section>
      </div>
    </>
  );
}

function Instructions({ agent }: { agent: AgentView }) {
  const doc = agent.instructions;
  if (!doc) return <p className="text-sm text-muted-foreground">This agent has no instructions file.</p>;
  return (
    <>
      <p className="break-words font-mono text-xs text-muted-foreground">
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
          {s.marketDaysOnly ? ", on days the market is open" : ""}.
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

/** A whole catalog, this agent's entries ticked. */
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
              <Badge variant="fact" shape="square">{shortCode(r.id)}</Badge>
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
