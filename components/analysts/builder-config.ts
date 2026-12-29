/**
 * The builder and editor proposal on its way to the database: the side
 * panel's view of it, the owner's edits on the panel, and the payload Create
 * and Apply send. One file, so a field the panel shows is a field that saves.
 */

import type { AgentConfigData } from "@/components/domain/agent-config-card";
import type { FormValues } from "@/components/analysts/AnalystConfigForm";
import type { BuilderConfig } from "@/lib/analyst-save";
import { NEW_ANALYST_DEFAULTS as D, normalizeTickers, watchlistAdds } from "@/lib/analyst-settings";

// ─── The panel: AgentConfigData ↔ FormValues ────────────────────────────────

export function toFormValues(config: AgentConfigData): FormValues {
  const watchlist = (config.watchlist ?? []).map((w) =>
    typeof w === "string" ? w : w.symbol,
  );

  return {
    name: config.name ?? "",
    description: config.description ?? null,
    analystPrompt: config.analystPrompt ?? null,
    watchlist,
    directionBias: config.directionBias ?? D.directionBias,
    setupIds: config.setupIds ?? [],
    maxOpenPositions: config.maxOpenPositions ?? D.maxOpenPositions,
    tradeSize: config.tradeSize ?? D.tradeSize,
    maxPositionTotal: config.maxPositionTotal ?? D.maxPositionTotal,
    sectors: config.sectors ?? [],
    marketCapMin: config.marketCapMin ?? null,
    marketCapMax: config.marketCapMax ?? null,
    exclusionList: config.exclusionList ?? [],
  };
}

export function applyChange<K extends keyof FormValues>(
  config: AgentConfigData,
  field: K,
  value: FormValues[K],
): AgentConfigData {
  // Pass-through fields where AgentConfigData and FormValues align 1:1.
  switch (field) {
    case "name":
    case "description":
    case "analystPrompt":
    case "directionBias":
    case "setupIds":
    case "maxOpenPositions":
    case "tradeSize":
    case "maxPositionTotal":
    case "sectors":
    case "marketCapMin":
    case "marketCapMax":
    case "exclusionList":
      return { ...config, [field]: value } as AgentConfigData;

    case "watchlist":
      return { ...config, watchlist: value as string[] };

    default:
      return config;
  }
}

/**
 * The editor panel's starting point: the analyst as it is, with the proposal
 * on top. A field the proposal leaves out (the money, unless the owner named
 * an amount; most in one stock; the direction) starts from
 * the analyst's own, never from a new analyst's default.
 */
export function editorPanelStart(
  currentConfig: Record<string, unknown>,
  proposed: AgentConfigData,
): AgentConfigData {
  const named = Object.fromEntries(Object.entries(proposed).filter(([, v]) => v !== undefined));
  return { ...(currentConfig as AgentConfigData), ...named };
}

// ─── What a change changes ──────────────────────────────────────────────────

/** A drafted change as an outside app's draft carries it (lib/mcp/analysts.ts): the draft, beside the analyst as it was then. */
export type DraftedChange = AgentConfigData & { currentConfig?: Record<string, unknown>; heldOrWatched?: string[] };

/** The draft apart from the analyst it was drafted beside. */
export function splitDraft({ currentConfig, heldOrWatched, ...config }: DraftedChange) {
  return { config: config as AgentConfigData, currentConfig, heldOrWatched };
}

type FieldKey = keyof AgentConfigData;
export type ChangeGroup = "trading" | "universe" | "prompt";

/** The change list's tabs and rows, in order. */
export const CHANGE_GROUPS: Record<ChangeGroup, { label: string; fields: { key: FieldKey; label: string }[] }> = {
  trading: {
    label: "Trading Rules",
    fields: [
      { key: "directionBias", label: "Direction" },
      { key: "setupIds", label: "Playbooks" },
      { key: "tradeSize", label: "Trade Size" },
      { key: "maxOpenPositions", label: "Max Positions" },
    ],
  },
  universe: {
    label: "Universe",
    fields: [
      { key: "sectors", label: "Sectors" },
      { key: "marketCapMin", label: "Market Cap Min" },
      { key: "marketCapMax", label: "Market Cap Max" },
      { key: "exclusionList", label: "Exclusion List" },
      { key: "watchlist", label: "Watchlist" },
    ],
  },
  prompt: {
    label: "Prompt",
    fields: [
      { key: "name", label: "Name" },
      { key: "description", label: "Description" },
      { key: "analystPrompt", label: "Strategy" },
    ],
  },
};

const isEmpty = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

function sameValue(key: FieldKey, a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    // The first setup is the analyst's signature, so their order is part of the value.
    const read = (list: unknown[]) => JSON.stringify(key === "setupIds" ? list : list.map((x) => JSON.stringify(x)).sort());
    return read(a) === read(b);
  }
  if (typeof a === "string" && typeof b === "string") return a.trim() === b.trim();
  return a === b;
}

/** The fields a proposal changes, by their whole values: the change list's rows, and all that a click on it in an outside app saves. */
export function changedFields(before: Record<string, unknown>, after: AgentConfigData, heldOrWatched?: string[]): FieldKey[] {
  return Object.values(CHANGE_GROUPS)
    .flatMap((g) => g.fields.map((f) => f.key))
    .filter((key) => {
      // A field the proposal leaves out keeps its value.
      if (after[key] === undefined) return false;
      // Apply only adds watches.
      if (key === "watchlist") return watchlistAdds(after.watchlist, heldOrWatched ?? (before.watchlist as string[] | undefined) ?? []).length > 0;
      return !sameValue(key, before[key], after[key]);
    });
}

/** A proposal cut to what it changes: the change list's fields, and on the watchlist only the names it adds. */
export function changesOnly(before: Record<string, unknown>, after: AgentConfigData, heldOrWatched: string[]): Partial<AgentConfigData> {
  const adds = new Set(watchlistAdds(after.watchlist, heldOrWatched));
  const value = (key: FieldKey) => (key === "watchlist" ? after.watchlist?.filter((w) => adds.has(normalizeTickers([w])[0])) : after[key]);
  return Object.fromEntries(changedFields(before, after, heldOrWatched).map((key) => [key, value(key)]));
}

// ─── Create and Apply ───────────────────────────────────────────────────────

/** Create: the builder's proposal as edited on the panel. */
export function toCreateInput(config: AgentConfigData): BuilderConfig {
  return {
    name: config.name ?? "Untitled Analyst",
    analystPrompt: config.analystPrompt ?? "General market research analyst",
    description: config.description,
    directionBias: config.directionBias ?? D.directionBias,
    setupIds: config.setupIds,
    sectors: config.sectors ?? [],
    tradeSize: config.tradeSize ?? D.tradeSize,
    maxPositionTotal: config.maxPositionTotal,
    maxOpenPositions: config.maxOpenPositions ?? D.maxOpenPositions,
    watchlist: (config.watchlist ?? []) as string[],
    exclusionList: (config.exclusionList ?? []) as string[],
    marketCapMin: config.marketCapMin ?? undefined,
    marketCapMax: config.marketCapMax ?? undefined,
  };
}

/** Apply: the editor's proposal. A field left undefined leaves the analyst's value alone. */
export function toApplyInput(config: AgentConfigData): Partial<BuilderConfig> {
  return {
    name: config.name,
    description: config.description,
    analystPrompt: config.analystPrompt,
    directionBias: config.directionBias,
    setupIds: config.setupIds,
    sectors: config.sectors,
    tradeSize: config.tradeSize,
    maxPositionTotal: config.maxPositionTotal,
    maxOpenPositions: config.maxOpenPositions,
    watchlist: config.watchlist as string[] | undefined,
    exclusionList: config.exclusionList as string[] | undefined,
    // null removes a bound; undefined keeps it.
    marketCapMin: config.marketCapMin,
    marketCapMax: config.marketCapMax,
  };
}
