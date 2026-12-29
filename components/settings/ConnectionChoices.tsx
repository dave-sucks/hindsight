"use client";

import { InfoRow } from "@/components/ui/info-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ConnectionChoices as Choices } from "@/lib/actions/mcp-connections.actions";

export const ACCOUNTS = { PAPER: "Paper", LIVE: "Live" } as const;

/** What a member chooses for a connected app, on the consent page and in Settings → Connections. */
export function ConnectionChoices({ value, disabled, onChange }: { value: Choices; disabled: boolean; onChange: (next: Choices) => void }) {
  return (
    <div className="space-y-3">
      <InfoRow label="Account" description="Paper money or real money. It reads this account's cash, positions and trades, and changes only this account's stocks and analysts. It can see the analysts and stocks of both." border={false}>
        <Select items={ACCOUNTS} value={value.environment} onValueChange={(v) => v && onChange({ ...value, environment: v })} disabled={disabled}>
          <SelectTrigger size="sm" aria-label="Account">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="PAPER">{ACCOUNTS.PAPER}</SelectItem>
            <SelectItem value="LIVE">{ACCOUNTS.LIVE}</SelectItem>
          </SelectContent>
        </Select>
      </InfoRow>
      <InfoRow
        label="Read only"
        description="It can read and change nothing. Off, it can also write a note, edit a stock's triggers, set its conviction and event date, start or stop a watch, pass on a stock, send one to the Writer and write a whole thesis itself. It can draft a new analyst or a change to one, and nothing is saved until you click. It never buys, sells, adds, answers a proposal, changes one that waits, or sets a trigger to Auto."
        border={false}
      >
        <Switch checked={value.readOnly} disabled={disabled} onCheckedChange={(readOnly) => onChange({ ...value, readOnly })} aria-label="Read only" />
      </InfoRow>
    </div>
  );
}
