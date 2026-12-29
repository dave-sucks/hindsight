"use client";

import { useState, useTransition } from "react";
import { Blocks, ChevronDown, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { disconnectApp, saveConnection, type ConnectionChoices as Choices } from "@/lib/actions/mcp-connections.actions";
import { relativeTime } from "@/lib/runs/agent-runs";
import { ACCOUNTS, ConnectionChoices } from "./ConnectionChoices";
import { ConnectionCard, ConnectionSubRow } from "./ConnectionCard";

export interface ConnectedApp extends Choices {
  id: string;
  name: string;
  lastUsedAt: string | null;
  /** Who connected it, when that is another member. */
  connectedBy: string | null;
}

/** The outside apps (ChatGPT, Claude) connected to Hindsight's tools: when each last called, what it may read, and Disconnect. */
export function ConnectedAppsCard({ apps, canEdit }: { apps: ConnectedApp[]; canEdit: boolean }) {
  return (
    <ConnectionCard
      logo={
        <div className="size-8 rounded-md bg-muted flex items-center justify-center">
          <Blocks className="size-4" />
        </div>
      }
      title="ChatGPT and Claude"
      description={
        apps.length
          ? "Apps that can read Hindsight. None of them can buy, sell or answer a proposal."
          : "No app is connected. Add Hindsight in ChatGPT or Claude and it asks for your approval here."
      }
      status={apps.length ? undefined : "not-connected"}
    >
      {apps.length ? apps.map((app) => <AppRow key={app.id} app={app} canEdit={canEdit} />) : null}
    </ConnectionCard>
  );
}

function AppRow({ app, canEdit }: { app: ConnectedApp; canEdit: boolean }) {
  const [choices, setChoices] = useState<Choices>({ environment: app.environment, readOnly: app.readOnly });
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function save(next: Choices) {
    startTransition(async () => {
      const saved = await saveConnection(app.id, next);
      if (saved.ok) setChoices(next);
      else toast.error(saved.error);
    });
  }

  function disconnect() {
    startTransition(async () => {
      const done = await disconnectApp(app.id);
      if (done.ok) toast.success(`${app.name} is disconnected`);
      else toast.error(done.error);
    });
  }

  const facts = [
    app.lastUsedAt ? `Last used ${relativeTime(app.lastUsedAt)}` : "Not used yet",
    ACCOUNTS[choices.environment],
    choices.readOnly ? "Read only" : null,
    app.connectedBy ? `Connected by ${app.connectedBy}` : null,
  ];

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <ConnectionSubRow
        label={app.name}
        // The time is relative to now, so the server's words can differ from the browser's by a minute.
        secondary={<span className="tabular-nums" suppressHydrationWarning>{facts.filter(Boolean).join(" · ")}</span>}
        trailing={
          canEdit ? (
            <CollapsibleTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label={`Manage ${app.name}`}>
                  <ChevronDown className={"transition-transform " + (open ? "rotate-180" : "")} />
                </Button>
              }
            />
          ) : undefined
        }
      >
        <CollapsibleContent>
          <div className="px-4 pb-4 pt-1 space-y-4">
            <ConnectionChoices value={choices} disabled={pending} onChange={save} />
            <Button variant="outline" size="sm" onClick={disconnect} disabled={pending}>
              <Unplug />
              Disconnect
            </Button>
          </div>
        </CollapsibleContent>
      </ConnectionSubRow>
    </Collapsible>
  );
}
