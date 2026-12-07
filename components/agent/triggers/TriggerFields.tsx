"use client";

/**
 * The trigger form's parts, shared by the Add trigger dialog and the pill's
 * popover. A condition is the same fields for every type, drawn from the
 * catalog (lib/agent/triggers/condition/measures):
 *
 *   tabs · setting · [ Below ▾ | value | from yesterday's close ▾ ]
 *   a line saying what to fix, while something is missing
 *
 * One joined control, the same three places on every measure: the direction
 * (one select, with one choice where the measure has one: "Above", "Every"),
 * the value, and what it is measured from when the measure has that. A
 * price's value is a number or a variable chip from the {x} in the input.
 *
 * docs/plans/TRIGGER_TYPES.md §7.
 */

import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarDays, DollarSign, FileText, Newspaper, Repeat, Variable, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonGroup } from "@/components/ui/button-group";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  conditionProblem,
  conditionsOf,
  isGroup,
  shapeOf,
  measureOf,
  settingDefs,
  settingOf,
  settingOptions,
  typeDef,
  variableDef,
  variableOptions,
  withDirection,
  withSetting,
  withVariable,
  type CheckContext,
  type Condition,
  type SettingDef,
  type TriggerType,
  type VariableDef,
  type VariableId,
  type When,
} from "@/lib/agent/triggers/condition";
import type { TriggerAction } from "@/lib/agent/triggers/types";
import { FIRE_MODES, approvalLine, fireModeLabel, fireModeOf, fireModeProblem, isFireMode, trimPctOf, type FireMode } from "@/lib/agent/triggers/fire-mode";
import { getAccountApprovalSettings, type AccountApprovalSettings } from "@/lib/actions/account-settings.actions";
import type { Trigger } from "@/lib/types/thesis-sheet";

export type Level = CheckContext["level"];

export const TYPE_ICON: Record<TriggerType, typeof DollarSign> = {
  price: DollarSign,
  indicator: Activity,
  earnings: CalendarDays,
  filing: FileText,
  news: Newspaper,
  schedule: Repeat,
};

/** What the form edits: the action, one condition or two (both must hold), what it does on fire, and a trim's size. */
export interface Draft {
  action: TriggerAction;
  conditions: Condition[];
  fireMode: FireMode;
  trimPct: number;
}

/** One condition, or two that must both hold. */
export function whenOf(d: Draft): When {
  return d.conditions.length === 1 ? d.conditions[0] : { match: "all", conditions: d.conditions };
}

/** A stored trigger as a draft, or null when the form can't show it (a removed kind, or more than two conditions). */
export function draftOf(t: Trigger): Draft | null {
  const w = shapeOf(t.predicate);
  if (!w || (isGroup(w) && w.conditions.length !== 2)) return null;
  return {
    action: t.action as TriggerAction,
    conditions: conditionsOf(w),
    fireMode: fireModeOf(t),
    trimPct: trimPctOf(t),
  };
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{children}</span>;
}

/** POST / PATCH / DELETE against the trigger routes, with the server's refusal as the error. */
export function useTriggerRequest(onDone: () => void) {
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send(method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
    setPending(true);
    setErr(null);
    try {
      const res = await fetch(url, {
        method,
        ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        let msg = text || `HTTP ${res.status}`;
        try {
          msg = (JSON.parse(text) as { error?: string }).error ?? msg;
        } catch {
          /* plain text */
        }
        throw new Error(msg);
      }
      setPending(false);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPending(false);
    }
  }
  return { pending, err, setErr, send };
}

/** On fire: the same three choices on every trigger, one the action can't take disabled. */
export function OnFireSelect({
  action,
  standing,
  value,
  onChange,
  disabled,
}: {
  action: TriggerAction;
  /** An account or analyst rule: Auto only on a sale. */
  standing: boolean;
  value: FireMode;
  onChange: (v: FireMode) => void;
  disabled: boolean;
}) {
  const [approval, setApproval] = useState<AccountApprovalSettings | null>(null);
  useEffect(() => {
    let live = true;
    getAccountApprovalSettings().then((s) => live && setApproval(s), () => null);
    return () => {
      live = false;
    };
  }, []);
  const line = approvalLine(action, approval);
  return (
    <div className="space-y-1.5">
      <FieldLabel>On fire</FieldLabel>
      <Select value={value} onValueChange={(v) => isFireMode(v) && onChange(v)} disabled={disabled}>
        <SelectTrigger width="full" aria-label="On fire">
          <SelectValue>{fireModeLabel(value, action)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start">
          {FIRE_MODES.map((m) => (
            <SelectItem key={m} value={m} disabled={fireModeProblem(action, m, { standing }) != null}>
              {fireModeLabel(m, action)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {line ? <p className="text-xs text-muted-foreground">{line}</p> : null}
    </div>
  );
}

/** A trim's size, the share of the position it sells in every On fire mode. Shown only for a trim. */
export function TrimSizeField({ trimPct, onTrimPct, disabled }: { trimPct: number; onTrimPct: (n: number) => void; disabled: boolean }) {
  const [text, setText] = useState(String(trimPct));
  // Follow a size set from outside (a reset) without fighting typing.
  useEffect(() => {
    if (Number(text) !== trimPct) setText(String(trimPct));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimPct]);
  return (
    <div className="space-y-1.5">
      <FieldLabel>Trim size</FieldLabel>
      <InputGroup>
        <InputGroupInput
          type="text"
          inputMode="numeric"
          value={text}
          aria-label="Trim size"
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            onTrimPct(Number(e.target.value));
          }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>% of the position</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}

// ── One condition ───────────────────────────────────────────────────────

export function ConditionFields({
  condition,
  onChange,
  ctx,
  disabled,
}: {
  condition: Condition;
  onChange: (c: Condition) => void;
  ctx: CheckContext;
  disabled: boolean;
}) {
  const m = measureOf(condition);
  const type = typeDef(m.type);
  const problem = disabled ? null : conditionProblem(condition, ctx);
  // The first place lists the measure's directions; a measure with one says its word there, as the only choice.
  const choices = m.buttons?.map((b) => ({ id: b.is as string, label: b.label })) ?? (m.word ? [{ id: "only", label: m.word }] : []);
  const chosen = m.buttons ? (condition.is ?? m.buttons[0].is) : "only";
  return (
    <div className="space-y-2">
      {type.measures.length > 1 ? (
        <Tabs
          value={m.id}
          onValueChange={(id) => {
            const next = type.measures.find((t) => t.id === id);
            if (next && next.id !== m.id) onChange(next.fresh());
          }}
        >
          <TabsList width="full">
            {type.measures.map((t) => (
              <TabsTrigger key={t.id} value={t.id} disabled={disabled}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      {settingDefs(condition)
        .filter((s) => s.options)
        .map((s) => (
          <SettingSelect key={s.key} condition={condition} setting={s} onChange={onChange} disabled={disabled} />
        ))}
      {/* One control: the direction, the value, and what it is measured from. */}
      <ButtonGroup width="full">
        {choices.length > 0 ? (
          <Select
            value={chosen}
            onValueChange={(v) => {
              const b = m.buttons?.find((x) => x.is === v);
              if (b) onChange(withDirection(condition, b.is, ctx));
            }}
            disabled={disabled}
          >
            <SelectTrigger aria-label="Direction">
              <SelectValue>{choices.find((c) => c.id === chosen)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start">
              {choices.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <ValueInput condition={condition} onChange={onChange} ctx={ctx} disabled={disabled} />
        {m.variables?.mode === "from" && !(condition.is && m.value.noneFor?.includes(condition.is)) ? (
          <FromSelect condition={condition} onChange={onChange} ctx={ctx} disabled={disabled} />
        ) : null}
      </ButtonGroup>
      {problem ? <p className="text-xs text-muted-foreground">{problem}</p> : null}
    </div>
  );
}

function SettingSelect({
  condition,
  setting,
  onChange,
  disabled,
}: {
  condition: Condition;
  setting: SettingDef;
  onChange: (c: Condition) => void;
  disabled: boolean;
}) {
  const options = settingOptions(condition, setting);
  const value = String(settingOf(condition, setting.key));
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const picked = options.find((o) => String(o.value) === v);
        if (picked) onChange(withSetting(condition, setting.key, picked.value));
      }}
      disabled={disabled}
    >
      <SelectTrigger width="full" aria-label={setting.label}>
        <SelectValue>{options.find((o) => String(o.value) === value)?.label ?? value}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={String(o.value)} value={String(o.value)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ── The value input: a typed number, or a variable chip ─────────────────

function ValueInput({
  condition,
  onChange,
  ctx,
  disabled,
}: {
  condition: Condition;
  onChange: (c: Condition) => void;
  ctx: CheckContext;
  disabled: boolean;
}) {
  const m = measureOf(condition);
  const v = m.value;
  const vars = m.variables;
  const options = disabled ? [] : variableOptions(condition, ctx);
  const [text, setText] = useState(condition.value != null ? String(condition.value) : "");
  // Follow a value changed from outside (a tab switch, a reset) without fighting typing.
  useEffect(() => {
    const typed = text.trim() === "" ? undefined : Number(text);
    if (typed !== condition.value) setText(condition.value != null ? String(condition.value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [condition.value]);

  const replaced = vars?.mode === "replace" && condition.variable != null;
  const clear = disabled ? undefined : () => onChange(withVariable(condition, undefined));
  // A button with no number (a named day): the input is its day.
  const daySetting = condition.is && v.noneFor?.includes(condition.is) ? settingDefs(condition).find((s) => s.date) : undefined;

  if (daySetting) {
    const day = condition.settings?.[daySetting.key];
    return (
      <InputGroup>
        <InputGroupInput
          type="date"
          value={typeof day === "string" ? day : ""}
          aria-label="Day"
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value) return onChange(withSetting(condition, daySetting.key, e.target.value));
            const { [daySetting.key]: _gone, ...rest } = condition.settings ?? {};
            void _gone;
            onChange({ ...condition, settings: Object.keys(rest).length ? rest : undefined });
          }}
        />
      </InputGroup>
    );
  }

  return (
    <InputGroup>
      {v.prefix && !replaced ? (
        <InputGroupAddon>
          <InputGroupText>{v.prefix}</InputGroupText>
        </InputGroupAddon>
      ) : null}
      {replaced && condition.variable ? (
        <InputGroupAddon>
          <VariableChip id={condition.variable} onRemove={clear} />
        </InputGroupAddon>
      ) : null}
      {v.none || replaced ? (
        // No number to type: the chip is the value.
        <span className="min-w-0 flex-1 truncate px-2 text-sm text-muted-foreground">{replaced ? null : v.placeholder}</span>
      ) : (
        // Text, not type="number": a number input won't shrink, and its arrows nudge a price by 1.
        <InputGroupInput
          type="text"
          inputMode={v.range?.integer ? "numeric" : "decimal"}
          size={6}
          value={text}
          placeholder={v.placeholder}
          aria-label="Value"
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            const n = e.target.value.trim() === "" ? undefined : Number(e.target.value);
            onChange({ ...condition, value: n != null && Number.isFinite(n) ? n : undefined });
          }}
        />
      )}
      {v.suffix && !replaced ? (
        <InputGroupAddon align="inline-end">
          <InputGroupText>{v.suffix}</InputGroupText>
        </InputGroupAddon>
      ) : null}
      {vars?.mode === "replace" && options.length > 0 ? (
        <InputGroupAddon align="inline-end">
          <VariableSelect value={condition.variable} options={options} title={vars.title} onPick={(id) => onChange(withVariable(condition, id))} />
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

/** What a % or a day count is measured from: the control's third part, a plain select that always holds one. */
function FromSelect({
  condition,
  onChange,
  ctx,
  disabled,
}: {
  condition: Condition;
  onChange: (c: Condition) => void;
  ctx: CheckContext;
  disabled: boolean;
}) {
  const vars = measureOf(condition).variables;
  if (!vars) return null;
  const options = variableOptions(condition, ctx);
  const word = vars.word ? vars.word(condition) : "from";
  return (
    <Select
      value={condition.variable ?? null}
      onValueChange={(v) => {
        const picked = options.find((o) => o.id === v);
        if (picked) onChange(withVariable(condition, picked.id));
      }}
      disabled={disabled}
    >
      <SelectTrigger aria-label={vars.title}>
        <SelectValue>{condition.variable ? `${word} ${variableDef(condition.variable).chip}` : vars.title}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" width="content">
        <VariableItems options={options} />
      </SelectContent>
    </Select>
  );
}

/** The variables a condition can take, as menu rows under their section names. */
function VariableItems({ options }: { options: readonly VariableDef[] }) {
  const groups = useMemo(() => {
    const out = new Map<string, VariableDef[]>();
    for (const o of options) out.set(o.group, [...(out.get(o.group) ?? []), o]);
    return [...out];
  }, [options]);
  return (
    <>
      {groups.map(([group, items]) => (
        <SelectGroup key={group}>
          {groups.length > 1 ? <SelectLabel>{group}</SelectLabel> : null}
          {items.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
    </>
  );
}

function VariableChip({ id, onRemove }: { id: VariableId; onRemove?: () => void }) {
  const def = variableDef(id);
  return (
    <Badge variant="variable" shape="rounded">
      <Variable data-icon="inline-start" />
      {def.chip}
      {onRemove ? (
        <button type="button" aria-label={`Remove ${def.chip}`} onClick={onRemove} className="ml-0.5 inline-flex rounded-sm hover:opacity-70">
          <X className="size-3" />
        </button>
      ) : null}
    </Badge>
  );
}

/** The {x} button inside the value input: a plain select of the variables this condition can take. */
function VariableSelect({
  value,
  options,
  title,
  onPick,
}: {
  value: VariableId | undefined;
  options: readonly VariableDef[];
  title: string;
  onPick: (id: VariableId) => void;
}) {
  return (
    <Select
      value={value ?? null}
      onValueChange={(v) => {
        const picked = options.find((o) => o.id === v);
        if (picked) onPick(picked.id);
      }}
    >
      <SelectTrigger variant="ghost" size="sm" chevron={false} aria-label={title} title={title}>
        <Variable />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end" width="content">
        <VariableItems options={options} />
      </SelectContent>
    </Select>
  );
}
