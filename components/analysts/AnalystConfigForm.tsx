"use client";

import { useState } from "react";
import { Info, ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/ui/markdown";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { Switch } from "@/components/ui/switch";
import { WatchlistRow, AddStockRow } from "@/components/ui/trade-row";
import { StockSearch } from "@/components/stocks/StockSearch";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { LevelTriggersSection } from "@/components/settings/LevelTriggersSection";
import { Section } from "@/components/analysts/config-section";
import { AutoStopSetting } from "@/components/settings/AutoStopSetting";
import { SECTORS } from "@/lib/universe/canonical";
import { mostInOneStock, tradeSizeOf } from "@/lib/agent/position-sizing";
import { MIN_OPEN_POSITIONS, moneyProblem, slotsProblem, type MoneyField } from "@/lib/analyst-settings";
import { setupIndex } from "@/lib/agent/knowledge/setups";

// ─── Form value shape ────────────────────────────────────────────────────────
// Canonical shape both wrappers normalize into. The form is presentation-only
// and emits onChange<K>(field, value) — wrappers decide where the value goes
// (DB save vs. local state).

export type FormValues = {
  name: string;
  description?: string | null;
  analystPrompt?: string | null;

  watchlist: string[];

  // Trading rules
  directionBias: "LONG" | "SHORT" | "BOTH";
  maxOpenPositions: number;
  // Sizing (lib/agent/position-sizing.ts): the trade size, what a full buy
  // spends (the agent buys it in full or half, an add is half), and the most
  // the analyst may hold in one stock, adds included.
  tradeSize: number;
  maxPositionTotal?: number;

  // Read-only context here — promotion / demotion runs through the Promote
  // dialog, not this form.
  tradingEnvironment?: "PAPER" | "LIVE";

  // Schedule — ISO weekdays (1=Mon..5=Fri) the daily morning run executes on.
  // Empty = every weekday (the cron reads empty defensively as "all weekdays").
  runDaysOfWeek?: number[];

  // The setups this analyst runs (DAV-280) — catalog ids, in the order
  // chosen. The first is its signature setup: its reviews seed the Triggers
  // tab. Empty = the whole catalog. Undefined = no such row.
  setupIds?: string[];

  // Notifications — owner email opt-out, live across every email path.
  emailAlerts?: boolean;

  // The paper analyst also given this one's new theses, null for none, and
  // the analysts to pick from. Undefined choices = no such row.
  twinAnalystId?: string | null;
  twinChoices?: Array<{ id: string; name: string }>;

  // Universe
  sectors: string[];
  marketCapMin: number | null;
  marketCapMax: number | null;
  exclusionList: string[];
};

export type FormChangeHandler = <K extends keyof FormValues>(
  field: K,
  value: FormValues[K],
) => void;

// ─── Public form component ───────────────────────────────────────────────────

export interface AnalystConfigFormProps {
  values: FormValues;
  onChange: FormChangeHandler;
  /** When true, Brief tab hides the name field (the wrapper renders it in a header). */
  hideName?: boolean;
  defaultTab?: "brief" | "watchlist" | "monitors" | "triggers" | "settings";
  /**
   * AgentConfig id. When supplied, a Triggers tab renders this analyst's
   * standing rules (the ANALYST level of the trigger cascade). Omitted on
   * the builder, where the analyst doesn't exist yet and so has nothing
   * to hang rules on.
   */
  analystId?: string;
  /** Symbol → live price, used by the watchlist rows. */
  livePrices?: Record<string, number>;
  /** When true, expose a Watchlist tab. Sheet hides it; builder/editor shows it. */
  showWatchlist?: boolean;
  /** Stocks the analyst already watches: dropped from their own page, so no Remove here. */
  watched?: string[];
}

export function AnalystConfigForm({
  values,
  analystId,
  onChange,
  hideName = false,
  defaultTab = "brief",
  livePrices,
  showWatchlist = false,
  watched,
}: AnalystConfigFormProps) {
  return (
    <TooltipProvider>
      <Tabs defaultValue={defaultTab} className="flex flex-col h-full min-h-0">
        <div className="px-3 pt-1 shrink-0">
          <TabsList>
            <TabsTrigger value="brief">Brief</TabsTrigger>
            {showWatchlist && <TabsTrigger value="watchlist">Watchlist</TabsTrigger>}
            {analystId && <TabsTrigger value="triggers">Triggers</TabsTrigger>}
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="brief" className="flex-1 min-h-0 mt-0">
          <ScrollArea className="h-full">
            <BriefTab values={values} onChange={onChange} hideName={hideName} />
          </ScrollArea>
        </TabsContent>

        {showWatchlist && (
          <TabsContent value="watchlist" className="flex-1 min-h-0 mt-0">
            <ScrollArea className="h-full">
              <WatchlistTab values={values} onChange={onChange} livePrices={livePrices} watched={watched} />
            </ScrollArea>
          </TabsContent>
        )}

        {analystId && (
          <TabsContent value="triggers" className="flex-1 min-h-0 mt-0">
            <ScrollArea className="h-full">
              <div className="space-y-3 p-3">
                <AutoStopSetting level="analyst" ownerId={analystId} />
                <LevelTriggersSection level="analyst" ownerId={analystId} />
              </div>
            </ScrollArea>
          </TabsContent>
        )}

        <TabsContent value="settings" className="flex-1 min-h-0 mt-0">
          <ScrollArea className="h-full">
            <SettingsTab values={values} onChange={onChange} />
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </TooltipProvider>
  );
}

// ─── Brief tab ───────────────────────────────────────────────────────────────

function BriefTab({
  values,
  onChange,
  hideName,
}: {
  values: FormValues;
  onChange: FormChangeHandler;
  hideName: boolean;
}) {
  return (
    <div className="p-3 flex flex-col gap-4">
      {!hideName && (
        <FieldGroup label="Name">
          <Input
            defaultValue={values.name}
            placeholder="Untitled Analyst"
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (next !== values.name) onChange("name", next);
            }}
          />
        </FieldGroup>
      )}

      <FieldGroup label="Description" tooltip="Short summary of what this analyst trades.">
        <Textarea
          defaultValue={values.description ?? ""}
          placeholder="Describe what this analyst trades…"
          rows={2}
          className="resize-y"
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next !== (values.description ?? "")) onChange("description", next || null);
          }}
        />
        <p className="text-xs text-muted-foreground/60">
          Recommended: 150–200 characters — shown on the analyst card.
        </p>
      </FieldGroup>

      <StrategyField
        value={values.analystPrompt ?? ""}
        onSave={(next) => onChange("analystPrompt", next || null)}
      />
    </div>
  );
}

// Strategy field: FieldGroup with an inline Edit/Cancel/Save action slot.
function StrategyField({
  value,
  onSave,
}: {
  value: string;
  onSave: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const action = editing ? (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setDraft(value);
          setEditing(false);
        }}
      >
        Cancel
      </Button>
      <Button
        size="sm"
        onClick={() => {
          if (draft !== value) onSave(draft);
          setEditing(false);
        }}
      >
        Save
      </Button>
    </div>
  ) : (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
    >
      Edit
    </Button>
  );

  return (
    <FieldGroup
      label="Strategy"
      tooltip="The analyst's playbook — how it picks trades. Markdown supported."
      action={action}
    >
      {editing ? (
        <Textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-h-[320px] text-xs font-mono resize-y"
          placeholder="Write the analyst's strategy playbook here. Markdown supported."
        />
      ) : value ? (
        <Markdown variant="compact" className="text-muted-foreground">
          {value}
        </Markdown>
      ) : (
        <p className="text-xs text-muted-foreground/60">
          No strategy yet. Click Edit to write one, or use the AI chat.
        </p>
      )}
    </FieldGroup>
  );
}

// ─── Watchlist tab ───────────────────────────────────────────────────────────
// Lives behind the form's `showWatchlist` prop. Builder/editor expose it; the
// settings sheet hides it (a watchlist isn't really a "setting").

function WatchlistTab({
  values,
  onChange,
  livePrices,
  watched,
}: {
  values: FormValues;
  onChange: FormChangeHandler;
  livePrices?: Record<string, number>;
  watched?: string[];
}) {
  return (
    <div className="flex flex-col">
      <Section
        label="Watchlist"
        tooltip="Tickers this analyst monitors first. Bypasses the Universe fence."
      >
        <div className="flex flex-col -mx-3">
          {values.watchlist.map((symbol) => (
            <WatchlistRow
              key={symbol}
              ticker={symbol}
              currentPrice={livePrices?.[symbol]}
              onRemove={
                watched?.includes(symbol)
                  ? undefined
                  : () => onChange("watchlist", values.watchlist.filter((s) => s !== symbol))
              }
            />
          ))}
          <StockSearch
            excludeSymbols={values.watchlist}
            trigger={<AddStockRow />}
            onSelect={(symbol) => {
              if (values.watchlist.includes(symbol)) return;
              onChange("watchlist", [...values.watchlist, symbol]);
            }}
          />
        </div>
      </Section>
    </div>
  );
}

// ─── Monitors tab ────────────────────────────────────────────────────────────
//
// When add/remove handlers are supplied, this tab matches the podcast
// SegmentConfigForm's MonitorsSections 1:1 — same Section labels, same
// row layout, same hover-X delete affordance, same ghost-row inline add
// at the bottom. Without handlers, it falls back to a read-only tooltip
// view (used by preview surfaces that don't have a backing analystId).

// The words this row shows. Stored values are enums; the panel reads in
// English, like every other row in it.
const DIRECTION_LABELS: Record<string, string> = {
  LONG: "Long",
  SHORT: "Short",
  BOTH: "Both",
};

function SettingsTab({
  values,
  onChange,
}: {
  values: FormValues;
  onChange: FormChangeHandler;
}) {
  // A money setting under $100 is not saved: its reason shows here, and the value is never raised to fit.
  const [moneyErrors, setMoneyErrors] = useState<Partial<Record<MoneyField, string>>>({});
  const saveMoney = (field: MoneyField, raw: string, was: number | undefined) => {
    const problem = moneyProblem(field, raw);
    setMoneyErrors((prev) => ({ ...prev, [field]: problem ?? undefined }));
    const n = parseFloat(raw);
    if (!problem && n !== was) onChange(field, n);
  };
  // Max positions under 1, or not whole, is not saved, the same way: its reason shows, and it is never moved to fit. There is no top.
  const [slotsError, setSlotsError] = useState<string | undefined>();
  const saveSlots = (raw: string) => {
    const problem = slotsProblem(raw === "" ? undefined : Number(raw));
    setSlotsError(problem ?? undefined);
    const n = Number(raw);
    if (!problem && n !== values.maxOpenPositions) onChange("maxOpenPositions", n);
  };
  return (
    <div className="flex flex-col">
      {/* Trading rules ─────────────────────────────────────────── */}
      <Section label="Trading rules">
        <div className="grid grid-cols-[1fr_auto] items-center gap-y-1 [&>*:nth-child(even)]:justify-self-end">
          <RowLabel
            label="Direction"
            tooltip="Bias the agent can take: Long only, Short only, or Both."
          />
          {/* Wrapper is load-bearing: base-ui Select.Root renders the trigger
              PLUS a visually-hidden form <input> as a SIBLING (see
              @base-ui/react SelectRoot: `children: [children, input]`). Without
              this div those are TWO direct grid children, throwing off the
              parent's `nth-child(even)` right-align count and shoving the NEXT
              row's label to the right. Keep the div. */}
          <div className="justify-self-end">
            <Select
              value={values.directionBias}
              onValueChange={(val) =>
                onChange("directionBias", val as FormValues["directionBias"])
              }
            >
              <SelectTrigger size="sm" variant="ghost">
                {/* The LABEL, not the stored enum. A bare <SelectValue /> shows
                    base-ui's raw value, so this row read "LONG" while every
                    other row read like English. */}
                <SelectValue>{DIRECTION_LABELS[values.directionBias] ?? values.directionBias}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="end">
                {Object.entries(DIRECTION_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {values.setupIds !== undefined && (
            <>
              <RowLabel
                label="Setups"
                tooltip="The playbook patterns this analyst may write a plan on. The first one chosen is its signature setup: its reviews start on the Triggers tab. None chosen = the whole playbook."
              />
              <div className="justify-self-end">
                <SetupsControl
                  value={values.setupIds}
                  onChange={(next) => onChange("setupIds", next)}
                />
              </div>
            </>
          )}

          {values.runDaysOfWeek !== undefined && (
            <>
              <RowLabel
                label="Daily run days"
                tooltip="ISO weekdays the 10 AM ET morning run executes for this analyst. Fewer days = lower cost. Intraday triggers are unaffected."
              />
              {/* Wrapped for the same base-ui hidden-input reason as Direction. */}
              <div className="justify-self-end">
                <RunDaysControl
                  value={values.runDaysOfWeek}
                  onChange={(next) => onChange("runDaysOfWeek", next)}
                />
              </div>
            </>
          )}

          <RowLabel
            label="Max Positions"
            tooltip="Most stocks this analyst can hold at once. A buy waiting for your approval counts; adding to a stock it already holds doesn't."
          />
          <Input
            type="number"
            defaultValue={values.maxOpenPositions}
            min={MIN_OPEN_POSITIONS}
            step={1}
            className={cn(GHOST_INPUT, "w-24 text-right tabular-nums")}
            onBlur={(e) => saveSlots(e.target.value)}
          />

          {/* Sizing (the owner's decision, Dec 3, 2026): two dollar settings,
              read by the same helpers the tools use
              (lib/agent/position-sizing.ts). */}
          <RowLabel
            label="Trade size"
            tooltip="What a new buy spends. The agent buys it in full, or half when it says why (a weak market, an all-or-nothing event ahead, a less sure idea). An add is half of it."
          />
          <Input
            type="number"
            defaultValue={values.tradeSize}
            min={100}
            step={100}
            className={cn(GHOST_INPUT, "w-24 text-right tabular-nums")}
            onBlur={(e) => saveMoney("tradeSize", e.target.value, values.tradeSize)}
          />

          <RowLabel
            label="Most in one stock"
            tooltip="The most this analyst may hold in one stock, adds included. A buy is capped at it, and an add is trimmed to the room left under it."
          />
          <Input
            type="number"
            defaultValue={values.maxPositionTotal}
            min={100}
            step={100}
            className={cn(GHOST_INPUT, "w-24 text-right tabular-nums")}
            onBlur={(e) => saveMoney("maxPositionTotal", e.target.value, values.maxPositionTotal)}
          />

          {values.twinChoices !== undefined && (
            <>
              <RowLabel
                label="Set up Twin Analyst"
                tooltip="Gets all the same theses, but runs as its own analyst with its own settings."
              />
              {/* Wrapped for the same base-ui hidden-input reason as Direction. */}
              <div className="justify-self-end">
                <TwinControl
                  value={values.twinAnalystId ?? null}
                  choices={values.twinChoices}
                  onChange={(next) => onChange("twinAnalystId", next)}
                />
              </div>
            </>
          )}
        </div>

        {/* What the two numbers mean in practice, resolved by the same
            helpers the tools use so the sentence can't drift from a buy. */}
        {[slotsError, ...Object.values(moneyErrors)].filter(Boolean).map((error) => (
          <p key={error} className="text-xs text-destructive">{error}</p>
        ))}
        {values.tradeSize > 0 && (
          <SizingNote tradeSize={values.tradeSize} maxPositionTotal={values.maxPositionTotal} />
        )}
      </Section>

      {/* Universe ──────────────────────────────────────────────── */}
      <Section label="Universe">
        <FieldGroup
          label="Sectors"
          tooltip="The GICS sectors this analyst covers. None means every sector."
        >
          <EnumChipsCombobox
            values={values.sectors}
            options={SECTORS}
            placeholder="Add a sector…"
            onChange={(next) => onChange("sectors", next)}
          />
        </FieldGroup>

        <FieldGroup
          label="Exclusion list"
          tooltip="Hard-blocked tickers. Rejected even when held or on the watchlist."
        >
          <FreeTextChipsCombobox
            values={values.exclusionList}
            placeholder="Ticker to block"
            uppercase
            onChange={(next) => onChange("exclusionList", next)}
          />
        </FieldGroup>

        <MarketCapRange
          min={values.marketCapMin}
          max={values.marketCapMax}
          onChange={(field, v) => onChange(field, v)}
        />
      </Section>

      {/* Notifications ─────────────────────────────────────────── */}
      {typeof values.emailAlerts === "boolean" && (
        <Section label="Notifications">
          <div className="grid grid-cols-[1fr_auto] items-center gap-y-1 [&>*:nth-child(even)]:justify-self-end">
            <RowLabel
              label="Email alerts"
              tooltip="Email the account owner on new trades, fills, and approval requests for this analyst."
            />
            <Switch
              checked={values.emailAlerts}
              onCheckedChange={(v) => onChange("emailAlerts", v)}
            />
          </div>
        </Section>
      )}
    </div>
  );
}

// ─── Twin control ────────────────────────────────────────────────────────────

const NO_TWIN = "NONE";

function TwinControl({
  value,
  choices,
  onChange,
}: {
  value: string | null;
  choices: Array<{ id: string; name: string }>;
  onChange: (next: string | null) => void;
}) {
  const items = [{ value: NO_TWIN, label: "None" }, ...choices.map((a) => ({ value: a.id, label: a.name }))];
  return (
    <Select items={items} value={value ?? NO_TWIN} onValueChange={(v) => onChange(!v || v === NO_TWIN ? null : v)}>
      <SelectTrigger size="sm" variant="ghost" aria-label="Twin analyst">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── Run days control ────────────────────────────────────────────────────────
// Multi-select (Mon–Fri) driving AgentConfig.runDaysOfWeek (ISO weekdays
// 1=Mon..5=Fri). The morning-research cron gates on this array; the 5-min
// trigger cron ignores it, so intraday reactivity fires every day.
//
// It is the SAME `Select` as Direction, in `multiple` mode —
// not a lookalike built out of DropdownMenu. base-ui appends on select and
// does not close the popup when `multiple`, which is the whole reason the
// hand-rolled checkbox menu existed. One component means one trigger, one
// popup and one check indicator, so these rows can't drift apart again.
//
// An empty stored value means "all weekdays" (the cron's defensive default),
// so a null/empty/unset value renders as all five selected. To keep the stored
// value unambiguous, the control refuses to deselect the final remaining day —
// there's always at least one run day.
const RUN_DAYS: ReadonlyArray<{ iso: number; label: string }> = [
  { iso: 1, label: "Mon" },
  { iso: 2, label: "Tue" },
  { iso: 3, label: "Wed" },
  { iso: 4, label: "Thu" },
  { iso: 5, label: "Fri" },
];

function RunDaysControl({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  // null/empty = all weekdays (cron semantics) → treat as all five selected.
  const selected =
    !value || value.length === 0 ? RUN_DAYS.map((d) => d.iso) : value;

  const summary =
    selected.length === RUN_DAYS.length
      ? "Every weekday"
      : RUN_DAYS.filter((d) => selected.includes(d.iso))
          .map((d) => d.label)
          .join(", ");

  return (
    <Select
      multiple
      value={selected}
      onValueChange={(next: number[]) => {
        // Never allow zero days — an empty array is read as "all weekdays",
        // the opposite of what deselecting the last day looks like.
        if (next.length === 0) return;
        onChange([...next].sort((a, b) => a - b));
      }}
    >
      <SelectTrigger size="sm" variant="ghost">
        <SelectValue>{summary}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {RUN_DAYS.map((day) => (
          <SelectItem key={day.iso} value={day.iso}>
            {day.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── Setups (DAV-280) ────────────────────────────────────────────────────────
// The same multi-`Select` as the run days. Order is the order chosen — base-ui
// appends each newly selected value — so the first setup stays the analyst's
// signature, whose rules seed its Triggers tab.
const SETUP_CHOICES = setupIndex();

function SetupsControl({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const chosen = value.filter((id) => SETUP_CHOICES.some((s) => s.id === id));
  const summary =
    chosen.length === 0
      ? "Whole playbook"
      : chosen
          .map((id) => SETUP_CHOICES.find((s) => s.id === id)?.name ?? id)
          .join(", ");

  return (
    <Select
      multiple
      value={chosen}
      onValueChange={(next: string[]) => onChange(next)}
    >
      <SelectTrigger size="sm" variant="ghost">
        <SelectValue>{summary}</SelectValue>
      </SelectTrigger>
      {/* The option labels ("Pre-catalyst run-up (PDUFA and dated binaries)") are far wider than
          the trigger, so the popup sizes to its content rather than the
          anchor. Same component, same styling — just not squeezed. */}
      <SelectContent width="content" alignItemWithTrigger={false} align="end">
        {SETUP_CHOICES.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── What the sizing settings do ─────────────────────────────────────────────
// One sentence in dollars, resolved by the SAME helpers the trade tools use
// (lib/agent/position-sizing.ts), so what the owner reads is what a buy spends.
function SizingNote({ tradeSize, maxPositionTotal }: { tradeSize: number; maxPositionTotal?: number }) {
  const trade = tradeSizeOf({ tradeSize });
  const most = mostInOneStock({ maxPositionTotal });
  if (trade == null) return null;
  const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;
  const cap = (n: number) => (most == null ? n : Math.min(n, most));
  return (
    <p className="text-xs text-muted-foreground">
      A full buy spends <span className="tabular-nums text-foreground">{fmt(cap(trade))}</span>, a half buy{" "}
      <span className="tabular-nums text-foreground">{fmt(cap(trade / 2))}</span>, and an add{" "}
      <span className="tabular-nums text-foreground">{fmt(trade / 2)}</span>
      {most != null && (
        <>
          {" "}until the stock holds <span className="tabular-nums text-foreground">{fmt(most)}</span>
        </>
      )}
      .
      {most != null && most < trade && (
        <>
          {" "}Most in one stock is under the trade size, so a full buy will be capped at{" "}
          <span className="tabular-nums text-foreground">{fmt(most)}</span>.
        </>
      )}
    </p>
  );
}

// ─── Shared building blocks ──────────────────────────────────────────────────
// Exported so podcast / segment config forms can reuse the EXACT same visual
// language. Don't fork these. If you need a new variant, add a prop here and
// share it across analyst + podcast surfaces. Section lives in its own file
// (./config-section.tsx) so a page can use it without this whole form.

export { Section };

export function FieldGroup({
  label,
  tooltip,
  action,
  children,
}: {
  label: string;
  tooltip?: React.ReactNode;
  /** Optional element rendered on the right side of the label row. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {action ? (
        <div className="flex items-center justify-between">
          <RowLabel label={label} tooltip={tooltip} />
          {action}
        </div>
      ) : (
        <RowLabel label={label} tooltip={tooltip} />
      )}
      {children}
    </div>
  );
}

// Single label component shared by Trading-rules rows and Universe field groups
// so they read at the same size/weight.
export function RowLabel({ label, tooltip }: { label: string; tooltip?: React.ReactNode }) {
  return (
    <span className="text-sm text-muted-foreground flex items-center gap-1">
      {label}
      {tooltip && (
        <Tooltip>
          <TooltipTrigger render={<span className="cursor-help inline-flex items-center" />}>
            <Info className="h-3 w-3 text-muted-foreground/70" />
          </TooltipTrigger>
          <TooltipContent className="max-w-xs text-xs">{tooltip}</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

// Ghost input override: no border/bg until hover/focus. The user explicitly
// granted this exception — keep the className local so the shadcn Input
// primitive itself stays untouched.
export const GHOST_INPUT =
  "border-transparent bg-transparent shadow-none dark:bg-transparent hover:bg-accent/50 hover:border-input focus-visible:bg-background focus-visible:border-ring";

// ─── Chip combobox wrappers ──────────────────────────────────────────────────
// Pure shadcn Combobox (multiple) — exactly the docs example. Long labels are
// truncated by slicing the displayed string (a string concern, not CSS) so the
// shadcn primitives stay byte-identical to the registry.

const CHIP_MAX_CHARS = 22;
const truncateChip = (s: string) =>
  s.length > CHIP_MAX_CHARS ? s.slice(0, CHIP_MAX_CHARS - 1) + "…" : s;

function EnumChipsCombobox({
  values,
  options,
  onChange,
  placeholder,
  renderItem,
}: {
  values: string[];
  options: readonly string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  renderItem?: (value: string) => string;
}) {
  const anchor = useComboboxAnchor();
  const display = (v: string) => (renderItem ? renderItem(v) : v);
  return (
    <Combobox
      multiple
      autoHighlight
      items={options as string[]}
      // Typing matches what is shown, not the raw value (an analyst's name, not its id).
      itemToStringLabel={(v: unknown) => display(v as string)}
      value={values}
      onValueChange={(next) => onChange((next as string[]) ?? [])}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(selected: unknown) => (
            <>
              {(selected as string[]).map((v) => (
                <ComboboxChip key={v}>{truncateChip(display(v))}</ComboboxChip>
              ))}
              <ComboboxChipsInput placeholder={values.length === 0 ? placeholder : ""} />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No items found.</ComboboxEmpty>
        <ComboboxList>
          {(item: unknown) => (
            <ComboboxItem key={item as string} value={item as string}>
              {display(item as string)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export { EnumChipsCombobox, FreeTextChipsCombobox };

function FreeTextChipsCombobox({
  values,
  onChange,
  placeholder,
  uppercase,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  uppercase?: boolean;
}) {
  const anchor = useComboboxAnchor();
  const [draft, setDraft] = useState("");

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    const normalized = uppercase ? trimmed.toUpperCase() : trimmed;
    if (!values.includes(normalized)) onChange([...values, normalized]);
    setDraft("");
  };

  return (
    <Combobox
      multiple
      items={values}
      value={values}
      onValueChange={(next) => onChange((next as string[]) ?? [])}
      inputValue={draft}
      onInputValueChange={(v) => setDraft(v)}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(selected: unknown) => (
            <>
              {(selected as string[]).map((v) => (
                <ComboboxChip key={v}>{truncateChip(v)}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                placeholder={values.length === 0 ? placeholder : ""}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && draft.trim()) {
                    e.preventDefault();
                    commit();
                  }
                }}
                onBlur={commit}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
    </Combobox>
  );
}


// ─── Market cap input ────────────────────────────────────────────────────────
// Stores dollars internally; displays in millions.

function MarketCapRange({
  min,
  max,
  onChange,
}: {
  min: number | null;
  max: number | null;
  onChange: (field: "marketCapMin" | "marketCapMax", v: number | null) => void;
}) {
  const display = (v: number | null) =>
    v != null && Number.isFinite(v) ? Math.round(v / 1_000_000) : "";

  const commit = (
    field: "marketCapMin" | "marketCapMax",
    raw: string,
    current: number | null,
  ) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      if (current !== null) onChange(field, null);
      return;
    }
    const millions = parseFloat(trimmed);
    if (!Number.isFinite(millions)) return;
    const dollars = Math.round(millions * 1_000_000);
    if (dollars !== current) onChange(field, dollars);
  };

  return (
    <FieldGroup
      label="Market cap range"
      tooltip="Floor and ceiling in $M. Tickers outside the range are rejected from the fence. Blank = no bound."
    >
      <div className="flex items-center gap-2">
        <InputGroup className="flex-1">
          <InputGroupInput
            type="number"
            defaultValue={display(min)}
            min={0}
            step={100}
            placeholder="Min"
            onBlur={(e) => commit("marketCapMin", e.target.value, min)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText>M</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <ArrowRight className="size-4 text-muted-foreground shrink-0" />
        <InputGroup className="flex-1">
          <InputGroupInput
            type="number"
            defaultValue={display(max)}
            min={0}
            step={100}
            placeholder="Max"
            onBlur={(e) => commit("marketCapMax", e.target.value, max)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText>M</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
      </div>
    </FieldGroup>
  );
}


