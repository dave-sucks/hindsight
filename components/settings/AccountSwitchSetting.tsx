"use client";

/**
 * One of the account's on/off settings as a row on the account's Triggers page: its name and what it does on the
 * left, the switch on the right. The page reads the account's value and passes the setting's save action
 * ("Agents can only tighten a stop or a Stop watching line", lib/actions/stop-raise.actions.ts; "A holding must
 * carry a sale", lib/actions/holding-sale.actions.ts).
 */

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

type Save = (on: boolean) => Promise<{ ok: true; on: boolean } | { ok: false; error: string }>;

export function AccountSwitchSetting({
  id,
  label,
  description,
  initial,
  canEdit,
  save: saveSetting,
}: {
  id: string;
  label: string;
  description: ReactNode;
  initial: boolean;
  canEdit: boolean;
  save: Save;
}) {
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();

  function save(next: boolean) {
    startTransition(async () => {
      const r = await saveSetting(next);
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
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={on} disabled={!canEdit || pending} onCheckedChange={save} />
    </div>
  );
}
