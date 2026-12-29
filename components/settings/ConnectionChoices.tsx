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
      <InfoRow label="Account" description="The account it reads: paper money or real money." border={false}>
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
        description="It can read and change nothing. Everything offered today only reads. Off, it may also use tools added later that edit your theses and analysts, never one that trades."
        border={false}
      >
        <Switch checked={value.readOnly} disabled={disabled} onCheckedChange={(readOnly) => onChange({ ...value, readOnly })} aria-label="Read only" />
      </InfoRow>
    </div>
  );
}
