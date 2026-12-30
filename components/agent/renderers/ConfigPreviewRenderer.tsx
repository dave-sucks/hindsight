"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AgentConfigCard,
  type AgentConfigData,
} from "@/components/domain/agent-config-card";
import { useToolUICallbacks } from "@/components/assistant-ui/tool-uis/tool-ui-shared";
import { CHANGE_GROUPS, changedFields, splitDraft, type ChangeGroup, type DraftedChange } from "@/components/analysts/builder-config";
import { watchlistAdds } from "@/lib/analyst-settings";
import { playbookName } from "@/lib/agent/knowledge/setups";
import type { ToolResult } from "@/lib/agent/tool-result";
import { cn } from "@/lib/utils";

interface Props {
  result: Extract<ToolResult, { ok: true }>;
  loading: boolean;
}

type FieldKey = keyof AgentConfigData;

// ── Value formatters ────────────────────────────────────────────────────────

function formatValue(key: FieldKey, val: unknown): string {
  if (val == null || val === "") return "—";

  // Generic array of primitives (sectors, exclusionList); playbooks are stored by id and read by name.
  if (Array.isArray(val)) {
    if (val.length === 0) return "—";
    return (key === "setupIds" ? val.map((id) => playbookName(String(id))) : val).join(", ");
  }

  if (
    (key === "tradeSize" ||
      key === "marketCapMin" ||
      key === "marketCapMax") &&
    typeof val === "number"
  ) {
    return `$${val.toLocaleString()}`;
  }
  return String(val);
}

const STRATEGY_CUT = 140;

/** A strategy's two sides: each one's opening, or the passage where they part when the openings are the same. */
function strategySides(before: string, after: string): [string, string] {
  let parts = 0;
  while (parts < before.length && before[parts] === after[parts]) parts++;
  const from = parts < STRATEGY_CUT ? 0 : Math.min(parts, before.indexOf(" ", parts - 40) + 1 || parts);
  const cut = (s: string) => (from ? "…" : "") + s.slice(from, from + STRATEGY_CUT) + (s.length > from + STRATEGY_CUT ? "…" : "");
  return [cut(before) || "—", cut(after) || "—"];
}

// ── Editor diff shape ───────────────────────────────────────────────────────

interface FieldDiff {
  key: FieldKey;
  label: string;
  before: string;
  after: string;
}

/** One tab's rows: its fields among the ones the proposal changes (changedFields). */
function diffsFor(
  group: ChangeGroup,
  changed: FieldKey[],
  before: Record<string, unknown>,
  after: AgentConfigData,
  heldOrWatched?: string[],
): FieldDiff[] {
  return CHANGE_GROUPS[group].fields.filter(({ key }) => changed.includes(key)).map(({ key, label }) => {
    if (key === "watchlist") {
      const adds = watchlistAdds(after.watchlist, heldOrWatched ?? (before.watchlist as string[] | undefined) ?? []);
      return { key, label, before: "", after: adds.map((s) => `+ ${s}`).join(", ") };
    }
    const [from, to] =
      key === "analystPrompt"
        ? strategySides(String(before[key] ?? ""), after.analystPrompt)
        : [formatValue(key, before[key]), formatValue(key, after[key])];
    return { key, label, before: from, after: to };
  });
}

// ── Renderer ────────────────────────────────────────────────────────────────

export function ConfigPreviewRenderer({ result, loading }: Props) {
  const draft = useMemo(
    () => (result.data ? splitDraft(result.data as DraftedChange) : null),
    [result.data],
  );
  const config = draft?.config ?? null;
  const {
    onConfirmConfig,
    onConfigSuggested,
    isCreating,
    confirmLabel,
    confirmingLabel,
    currentConfig: editing,
    heldOrWatched,
  } = useToolUICallbacks();
  // The editor's page knows its analyst; a change drafted in an outside app carries its own.
  const currentConfig = editing ?? draft?.currentConfig;

  const configSuggestedRef = useRef(onConfigSuggested);
  configSuggestedRef.current = onConfigSuggested;

  useEffect(() => {
    if (config && configSuggestedRef.current) {
      configSuggestedRef.current(config);
    }
  }, [config]);

  if (loading || !config) return null;

  // Editor mode — tabbed cherry-pick diff.
  if (currentConfig) {
    return (
      <EditorDiff
        currentConfig={currentConfig}
        heldOrWatched={editing ? heldOrWatched : draft?.heldOrWatched}
        whose={editing ? undefined : result.summary}
        proposed={config}
        onConfirmConfig={onConfirmConfig}
        isApplying={!!isCreating}
        confirmLabel={confirmLabel}
        confirmingLabel={confirmingLabel}
      />
    );
  }

  // Builder mode: compact card when the panel is taking care of the full config.
  if (onConfigSuggested) {
    return (
      <div className="my-2">
        <Card className="overflow-hidden p-0 gap-0">
          <div className="px-3 py-2 border-b flex items-center justify-between gap-2">
            <span className="text-sm font-brand font-semibold truncate">
              {config.name ?? "Analyst"}
            </span>
            <span className="text-xs text-muted-foreground">Analyst</span>
          </div>
          <div className="p-3">
            {config.description && (
              <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
                {config.description}
              </p>
            )}
            <p className="text-xs text-muted-foreground/60 mt-1.5">
              Review the strategy, resources, and configuration in the panel.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  // Builder mode: inline full card with confirm button
  return (
    <div className="my-2">
      <AgentConfigCard
        {...config}
        onConfirm={onConfirmConfig ? () => onConfirmConfig(config) : undefined}
        isCreating={isCreating}
        showConfirmButton={!!onConfirmConfig}
        confirmLabel={confirmLabel}
        confirmingLabel={confirmingLabel}
      />
    </div>
  );
}

// ── Editor diff — tabs + cherry-pick checkboxes + fence preview ─────────────

function EditorDiff({
  currentConfig,
  heldOrWatched,
  whose,
  proposed,
  onConfirmConfig,
  isApplying,
  confirmLabel,
  confirmingLabel,
}: {
  currentConfig: Record<string, unknown>;
  heldOrWatched?: string[];
  /** Which analyst, where the page isn't its own. */
  whose?: string;
  proposed: AgentConfigData;
  onConfirmConfig: ((config: AgentConfigData) => void) | undefined;
  isApplying: boolean;
  confirmLabel?: string;
  confirmingLabel?: string;
}) {
  // Per-tab diff computation (memoized — stable across toggles).
  const groupDiffs = useMemo(() => {
    const changed = changedFields(currentConfig, proposed, heldOrWatched);
    const rows = (g: ChangeGroup) => diffsFor(g, changed, currentConfig, proposed, heldOrWatched);
    return { trading: rows("trading"), universe: rows("universe"), prompt: rows("prompt") };
  }, [currentConfig, proposed, heldOrWatched]);

  const totalChanges =
    groupDiffs.trading.length +
    groupDiffs.universe.length +
    groupDiffs.prompt.length;

  // Which fields are approved. Default: everything selected.
  const allKeys = useMemo(
    () =>
      ([] as FieldKey[]).concat(
        ...(["trading", "universe", "prompt"] as const).map(
          (g) => groupDiffs[g].map((d) => d.key),
        ),
      ),
    [groupDiffs],
  );

  const [approved, setApproved] = useState<Set<FieldKey>>(
    () => new Set(allKeys),
  );
  // Reset approved set when the set of changed fields changes (new proposal).
  useEffect(() => {
    setApproved(new Set(allKeys));
  }, [allKeys]);

  const toggleField = (key: FieldKey) => {
    setApproved((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const approvedCount = approved.size;
  const allSelected = approvedCount === allKeys.length;

  const toggleAll = () => {
    setApproved((prev) =>
      prev.size === allKeys.length ? new Set() : new Set(allKeys),
    );
  };

  const handleApply = () => {
    if (!onConfirmConfig) return;
    // Build a partial AgentConfigData: approved fields keep their proposed
    // value, unapproved changed fields roll back to currentConfig values so
    // the update action leaves those columns alone.
    const patched: AgentConfigData = { ...proposed };
    for (const key of allKeys) {
      if (!approved.has(key)) {
        (patched as Record<string, unknown>)[key as string] =
          currentConfig[key as string];
      }
    }
    onConfirmConfig(patched);
  };

  if (totalChanges === 0) {
    return (
      <Card className="p-4 mt-1">
        {whose && <p className="text-sm">{whose}</p>}
        <p className="text-sm text-muted-foreground">No changes detected.</p>
      </Card>
    );
  }

  return (
    <div className="my-2 space-y-3">
      {whose && <p className="text-sm">{whose}</p>}
      <Card className="overflow-hidden p-0">
        <div className="p-3 border-b flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium">Proposed Changes</h4>
          {onConfirmConfig && <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              {approvedCount} of {totalChanges} selected
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleAll}
              className="h-6 text-xs"
            >
              {allSelected ? "Unselect all" : "Select all"}
            </Button>
          </div>}
        </div>

        <Tabs defaultValue={firstGroupWithChanges(groupDiffs)} className="p-0">
          <div className="px-3 pt-2">
            <TabsList>
              {(["trading", "universe", "prompt"] as const).map(
                (g) => {
                  const n = groupDiffs[g].length;
                  return (
                    <TabsTrigger key={g} value={g} disabled={n === 0}>
                      {CHANGE_GROUPS[g].label}
                      {n > 0 && (
                        <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">
                          {n}
                        </span>
                      )}
                    </TabsTrigger>
                  );
                },
              )}
            </TabsList>
          </div>

          {(["trading", "universe", "prompt"] as const).map((g) => (
            <TabsContent key={g} value={g} className="p-3">
              {groupDiffs[g].length === 0 ? (
                <p className="text-xs text-muted-foreground">No changes.</p>
              ) : (
                <div className="space-y-2.5">
                  {groupDiffs[g].map((d) => (
                    <DiffRow
                      key={d.key}
                      diff={d}
                      checked={approved.has(d.key)}
                      onToggle={onConfirmConfig && (() => toggleField(d.key))}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </Card>

      {onConfirmConfig && (
        <Button
          onClick={handleApply}
          disabled={isApplying || approvedCount === 0}
          className="w-full h-10"
          size="default"
        >
          <Check className="h-4 w-4 mr-2" />
          {isApplying
            ? confirmingLabel ?? "Applying…"
            : approvedCount === totalChanges
              ? (confirmLabel ?? "Apply Changes")
              : `Apply ${approvedCount} selected change${approvedCount === 1 ? "" : "s"}`}
        </Button>
      )}
    </div>
  );
}

function firstGroupWithChanges(
  diffs: Record<ChangeGroup, FieldDiff[]>,
): ChangeGroup {
  for (const g of ["trading", "universe", "prompt"] as const) {
    if (diffs[g].length > 0) return g;
  }
  return "trading";
}

// ── DiffRow ─────────────────────────────────────────────────────────────────
// Checkbox + before→after. Side-by-side when both values are short; stacks
// vertically with a down arrow when either side is long. Muted+strike for
// removed, foreground for added.

const STACK_THRESHOLD = 60;

function DiffRow({
  diff,
  checked,
  onToggle,
}: {
  diff: FieldDiff;
  checked: boolean;
  /** Absent where nothing can be applied: the row is only read. */
  onToggle?: () => void;
}) {
  const shouldStack =
    diff.before.length > STACK_THRESHOLD || diff.after.length > STACK_THRESHOLD;

  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-md border p-2.5 transition-colors",
        !checked && "opacity-60",
      )}
    >
      <Checkbox
        checked={checked}
        disabled={!onToggle}
        onCheckedChange={onToggle}
        className="mt-0.5"
      />
      <div className="flex-1 min-w-0 text-sm">
        <span className="text-xs text-muted-foreground">{diff.label}</span>
        {!diff.before ? (
          <div className="mt-1 text-foreground font-medium break-words">{diff.after}</div>
        ) : shouldStack ? (
          <div className="mt-1 flex flex-col gap-1.5">
            <span className="line-through text-muted-foreground/60 break-words">
              {diff.before}
            </span>
            <ArrowDown className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-foreground font-medium break-words">
              {diff.after}
            </span>
          </div>
        ) : (
          <div className="mt-1 flex items-start gap-2">
            <span className="line-through text-muted-foreground/60 break-words basis-1/2 min-w-0">
              {diff.before}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-1" />
            <span className="text-foreground font-medium break-words basis-1/2 min-w-0">
              {diff.after}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
