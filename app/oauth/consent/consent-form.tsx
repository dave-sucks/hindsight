"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { ConnectionChoices } from "@/components/settings/ConnectionChoices";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { approveApp, denyApp, type ConnectionChoices as Choices } from "@/lib/actions/mcp-connections.actions";
import type { AppAsking } from "@/lib/mcp/consent";

/** The question itself: which app asks, what it could do, the member's two choices, and Approve or Deny. */
export function ConsentForm({
  app,
  signedInAs,
  mayApprove,
  environment,
}: {
  app: AppAsking;
  signedInAs: string | null;
  mayApprove: boolean;
  environment: Choices["environment"];
}) {
  const [choices, setChoices] = useState<Choices>({ environment, readOnly: true });
  const [pending, startTransition] = useTransition();

  function answer(ask: () => Promise<{ url: string } | { error: string }>) {
    startTransition(async () => {
      const said = await ask();
      if ("url" in said) window.location.assign(said.url);
      else toast.error(said.error);
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Connect {app.clientName} to Hindsight?</h1>
        <p className="text-sm text-muted-foreground">
          You will be sent back to {app.sendsBackTo}. If you didn&apos;t just start this from {app.clientName}, choose Deny.
          {signedInAs ? ` You are signed in as ${signedInAs}.` : ""}
        </p>
      </div>

      <Card>
        <CardContent>
          <ul className="space-y-2 text-sm">
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-positive" />
              It can read your analysts, stocks, trades and account.
            </li>
            {!choices.readOnly && (
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-positive" />
                It can write a note, edit a stock&apos;s triggers, set its conviction and event date, start or stop a watch, pass on a stock, send one to the Writer and write a whole thesis itself.
              </li>
            )}
            {!choices.readOnly && (
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-positive" />
                It can draft a new analyst, or a change to one. Nothing is saved until you click Create or Apply on the draft.
              </li>
            )}
            <li className="flex items-start gap-2">
              <X className="mt-0.5 size-4 shrink-0 text-negative" />
              It cannot buy, sell, add, answer a proposal, change one that waits, or set or change an Auto trigger.
            </li>
          </ul>
        </CardContent>
      </Card>

      {mayApprove ? (
        <Card>
          <CardContent>
            <ConnectionChoices value={choices} disabled={pending} onChange={setChoices} />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">You can only view this account, so you can&apos;t connect an app to it. Ask its owner or an editor.</p>
      )}

      <div className="flex items-center gap-2">
        {mayApprove && (
          <Button onClick={() => answer(() => approveApp(app.authorizationId, choices))} disabled={pending}>
            Approve
          </Button>
        )}
        <Button variant="outline" onClick={() => answer(() => denyApp(app.authorizationId))} disabled={pending}>
          Deny
        </Button>
        {pending && <Spinner />}
      </div>
    </div>
  );
}
