"use client";

/**
 * Agents can only tighten a stop or a Stop watching line — one row on the account's Triggers page: its
 * name and what it does on the left, the switch on the right. The page reads
 * the account's value; the switch saves it (lib/actions/stop-raise.actions.ts).
 */

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { saveAgentsOnlyRaiseStops } from "@/lib/actions/stop-raise.actions";

export function AgentsRaiseStopsSetting({ initial, canEdit }: { initial: boolean; canEdit: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();

  function save(next: boolean) {
    startTransition(async () => {
      const r = await saveAgentsOnlyRaiseStops(next);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setOn(r.on);
    });
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor="agents-only-raise-stops">Agents can only tighten a stop or a Stop watching line</Label>
        <p className="text-xs text-muted-foreground">
          On: an agent may move a stop on a stock we hold up, never down, and never take it off. On a stock we watch, it may move the Stop watching line closer, never further away, and take it off only with the stock&apos;s buy. Only you loosen or remove either, from the stock&apos;s page. Off: an agent may lower a stop too, inside the analyst&apos;s Stop when buying %, and loosen or remove a Stop watching line.
        </p>
      </div>
      <Switch id="agents-only-raise-stops" checked={on} disabled={!canEdit || pending} onCheckedChange={save} />
    </div>
  );
}
