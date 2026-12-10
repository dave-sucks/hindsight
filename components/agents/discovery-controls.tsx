"use client";

/**
 * A discovery agent's controls in its sheet on the Agents page (expert review
 * 5.9-9): its switch (Off, Trial, On), the most stocks a run may send, and the
 * analysts it feeds, the owner's for every discovery agent the same way. Each
 * saves on change; a change takes effect from its next run. OWNER-only: others
 * see the same controls, disabled. Rows in the analyst's Settings sheet's
 * style (components/analysts/AnalystConfigForm.tsx): a label with its tooltip
 * at the left, the control at the right. This is where an agent's editor grows
 * (hub gap g-own-discovery-agent).
 */

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EnumChipsCombobox, RowLabel } from "@/components/analysts/AnalystConfigForm";
import { setDiscoverySetting } from "@/lib/actions/discovery-settings.actions";
import type { DiscoveryMode, DiscoverySetting } from "@/lib/agent/discovery/settings";

export const MODE_LABEL: Record<DiscoveryMode, string> = { OFF: "Off", TRIAL: "Trial", ON: "On" };

const MODES: Array<{ value: DiscoveryMode; label: string }> = (["OFF", "TRIAL", "ON"] as const).map((value) => ({ value, label: MODE_LABEL[value] }));

const SAVED: Record<DiscoveryMode, string> = {
  OFF: "is off: it won't run",
  TRIAL: "is on Trial: it saves its picks and sends nothing",
  ON: "is on: it sends its picks to research",
};

/** The grid every settings row sits in (the analyst's Settings sheet). */
export const ROWS = "grid grid-cols-[1fr_auto] items-center gap-y-1 [&>*:nth-child(even)]:justify-self-end";

export function DiscoveryControls({
  agent,
  name,
  initial,
  analysts,
  canEdit,
  onSaved,
}: {
  agent: string;
  name: string;
  initial: DiscoverySetting;
  analysts: Array<{ id: string; name: string; enabled: boolean }>;
  canEdit: boolean;
  /** The saved setting, for the row behind the sheet. */
  onSaved?: (s: DiscoverySetting) => void;
}) {
  const [setting, setSetting] = useState<DiscoverySetting>(initial);
  const [limit, setLimit] = useState(String(initial.sendsPerRun));
  const [pending, startTransition] = useTransition();
  const label = (id: string) => {
    const a = analysts.find((x) => x.id === id);
    return a ? `${a.name}${a.enabled ? "" : " (paused)"}` : "An analyst no longer here";
  };

  function save(patch: Partial<DiscoverySetting>, done: (s: DiscoverySetting) => string) {
    startTransition(async () => {
      const r = await setDiscoverySetting({ agent, ...patch });
      if (!r.ok) {
        toast.error(r.error);
        setLimit(String(setting.sendsPerRun));
        return;
      }
      setSetting(r.setting);
      setLimit(String(r.setting.sendsPerRun));
      onSaved?.(r.setting);
      toast.success(done(r.setting));
    });
  }

  function commitLimit() {
    const raw = limit.trim();
    const value = Number(raw);
    if (raw === "" || value === setting.sendsPerRun) return setLimit(String(setting.sendsPerRun));
    save({ sendsPerRun: value }, (s) => `${name} now sends at most ${s.sendsPerRun} a run`);
  }

  return (
    <>
      <div className={ROWS}>
        <RowLabel label="Switch" tooltip="Off: it doesn't run. Trial: it runs and saves the stocks it would have sent, and sends nothing to research. On: it sends them to the Writer. A change takes effect from its next run." />
        <div className="justify-self-end">
          <Select
            items={MODES}
            value={setting.mode}
            disabled={!canEdit || pending}
            onValueChange={(v) => v && v !== setting.mode && save({ mode: v as DiscoveryMode }, (s) => `${name} ${SAVED[s.mode]}`)}
          >
            <SelectTrigger size="sm" aria-label={`${name}: switch`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODES.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RowLabel label="Most stocks a run" tooltip="The most stocks one run may send to research, or save as picks on Trial. Each one sent is a Writer's run." />
        <div className="w-24">
          <InputGroup>
            <InputGroupInput
              type="text"
              inputMode="numeric"
              size={3}
              value={limit}
              aria-label={`${name}: most stocks a run`}
              disabled={!canEdit || pending}
              onChange={(e) => setLimit(e.target.value)}
              onBlur={commitLimit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitLimit();
              }}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>stocks</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </div>
        <RowLabel
          label="Analysts"
          tooltip={analysts.length === 0 ? "You have no analysts yet. Make one, then pick it here." : "It runs once for each of these that isn't paused, with that analyst's playbooks, universe and book, and sends what it finds to that analyst. With none picked it doesn't run."}
        />
        <span className="text-sm text-muted-foreground">{analysts.length === 0 ? "None yet" : !canEdit ? setting.analystIds.map(label).join(", ") || "None" : ""}</span>
      </div>
      {analysts.length > 0 && canEdit && (
        <EnumChipsCombobox
          values={setting.analystIds}
          options={analysts.map((a) => a.id)}
          renderItem={label}
          placeholder="Pick analysts"
          onChange={(next) =>
            !pending && save({ analystIds: next }, (s) => (s.analystIds.length ? `${name} now feeds ${s.analystIds.map(label).join(", ")}` : `${name} feeds no analyst: it won't run`))
          }
        />
      )}
    </>
  );
}
