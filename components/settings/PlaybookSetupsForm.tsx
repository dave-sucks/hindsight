"use client";

/**
 * The playbook, as a list of setups.
 *
 * One row per setup — code, name, how long its research stays fresh, and its numbers in
 * a sentence — and a sheet behind each row for the detail and the editing.
 * Same shape as every other list in the app: the row carries what you scan
 * for, the sheet carries everything else (see the thesis sheet and the
 * analyst configuration sheet). The row never edits.
 *
 * The words in the sheet are the playbook's and read-only, every field of it
 * in the order a trade meets them, "None" where a playbook sets none (the
 * rules kept as values put into words by playbook-fields.ts), and so are its
 * triggers for now: the pills the thesis sheet draws, grouped by when each is
 * written. The numbers are the account's: each one sits on its own label-left
 * / value-right row (`InfoRow`, the same rows the thesis sheet uses), shows
 * the playbook's value underneath when this account has changed it, and
 * Save / Reset sit at the bottom of the sheet.
 */

import { useState, useTransition } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoRow } from "@/components/ui/info-row";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { GHOST_INPUT } from "@/components/analysts/AnalystConfigForm";
import { PillRow } from "@/components/docs/trigger-bits";
import { DIALOG_ACTIONS, type When } from "@/lib/agent/triggers/condition";
import { WRITTEN_ON, type WrittenOn } from "@/lib/agent/knowledge/playbook-templates";
import { cn } from "@/lib/utils";
import {
  savePlaybookSetup,
  type PlaybookSetupView,
} from "@/lib/actions/playbook-settings.actions";
import type { SetupOverride } from "@/lib/agent/knowledge/setup-overrides";
import type { PlaybookField } from "@/lib/agent/knowledge/playbook-fields";

interface NumberField {
  key: keyof SetupOverride;
  label: string;
  /** Unit shown beside the input. */
  suffix: string;
  help: string;
  nullable: boolean;
  step: number;
}

const NUMBER_FIELDS: NumberField[] = [
  {
    key: "minAtr",
    label: "Closest stop",
    suffix: "ATR",
    help: "A stop closer than this many days' typical range is inside the noise.",
    nullable: false,
    step: 0.25,
  },
];

const WRITTEN_LABEL: Record<WrittenOn, string> = { WATCH: "On a watch", PROPOSAL: "With the buy", FILL: "At the fill" };

/** "9 triggers" — the row's one-line shape. The widest stop is the analyst's, not the playbook's. */
function numbersSentence(setup: PlaybookSetupView): string {
  return `${setup.templates.length} trigger${setup.templates.length === 1 ? "" : "s"}`;
}

/** The playbook's triggers, read-only: one block per moment they are written, one row per action. */
function PlaybookTriggers({ setup }: { setup: PlaybookSetupView }) {
  return (
    <PlaybookBlock label="Triggers">
      {setup.templates.length === 0 ? <p className="text-muted-foreground">{"None of its own: the entry setup's lines apply."}</p> : null}
      <div className="space-y-3">
        {WRITTEN_ON.map((on) => {
          const mine = setup.templates.filter((t) => t.writtenOn === on);
          if (mine.length === 0) return null;
          return (
            <div key={on} className="space-y-1.5">
              <p className="text-xs text-muted-foreground">{WRITTEN_LABEL[on]}</p>
              {DIALOG_ACTIONS.filter((a) => mine.some((t) => t.action === a)).map((a) => (
                <PillRow key={a} action={a} held={on !== "WATCH"} specs={mine.filter((t) => t.action === a).map((t) => ({ action: t.action, when: t.predicate as When, why: t.rationale, fireMode: t.fireMode, trimPct: t.trimPct }))} />
              ))}
            </div>
          );
        })}
      </div>
    </PlaybookBlock>
  );
}

// ── Row ──────────────────────────────────────────────────────────────────────
// Code + name on top, research age + numbers underneath, "Changed" when this
// account has moved something. The whole row opens the sheet.

function SetupRow({
  setup,
  onOpen,
}: {
  setup: PlaybookSetupView;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-md px-2 text-left transition-colors hover:bg-accent/40"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-muted-foreground">{setup.code}</span>
          <span className="truncate text-sm font-medium">{setup.name}</span>
          {setup.overridden.length > 0 ? (
            <Badge variant="secondary">Changed</Badge>
          ) : null}
        </div>
        <p className="truncate text-xs text-muted-foreground tabular-nums">
          Research stale after {setup.researchAgeDays} days — {numbersSentence(setup)}
        </p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

// ── Sheet ────────────────────────────────────────────────────────────────────

/** A labelled block of the playbook's own prose. */
function PlaybookBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="text-sm leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

/** A field the playbook doesn't set: every playbook shows every field. */
function None() {
  return <span className="text-muted-foreground">None</span>;
}

/** A rule kept in code as a value, in words, with how code prices it when it names a line on the chart. */
function FieldBlock({ label, field }: { label: string; field: PlaybookField }) {
  return (
    <PlaybookBlock label={label}>
      <p>{field.says}</p>
      {field.priced ? <p className="text-xs text-muted-foreground tabular-nums">Priced as {field.priced}</p> : null}
    </PlaybookBlock>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2">
          <span className="select-none text-muted-foreground/50">•</span>
          <span className="flex-1">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function SetupSheet({
  setup,
  canEdit,
  open,
  onOpenChange,
  onSaved,
}: {
  setup: PlaybookSetupView;
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (v: PlaybookSetupView) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      NUMBER_FIELDS.map((f) => [
        f.key,
        setup.numbers[f.key] == null ? "" : String(setup.numbers[f.key]),
      ]),
    ),
  );
  const [pending, start] = useTransition();

  const dirty = NUMBER_FIELDS.some(
    (f) => (values[f.key] === "" ? null : Number(values[f.key])) !== setup.numbers[f.key],
  );

  function submit(numbers: SetupOverride) {
    start(async () => {
      try {
        const saved = await savePlaybookSetup({ setupId: setup.id, numbers });
        onSaved(saved);
        setValues(
          Object.fromEntries(
            NUMBER_FIELDS.map((f) => [
              f.key,
              saved.numbers[f.key] == null ? "" : String(saved.numbers[f.key]),
            ]),
          ),
        );
        toast.success(`${setup.name}: saved`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    });
  }

  function save() {
    const numbers: SetupOverride = {};
    for (const f of NUMBER_FIELDS) {
      const raw = values[f.key];
      if (raw === "") {
        if (f.nullable) (numbers as Record<string, unknown>)[f.key] = null;
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        toast.error(`${f.label}: not a number`);
        return;
      }
      (numbers as Record<string, unknown>)[f.key] = n;
    }
    submit(numbers);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="lg" floating>
        <SheetHeader>
          <SheetTitle>{setup.name}</SheetTitle>
          <SheetDescription>{setup.summary}</SheetDescription>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <Badge variant="outline">{setup.code}</Badge>
            <Badge variant="secondary">
              Research stale after {setup.researchAgeDays} days
            </Badge>
          </div>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-6">
          {/* ── The playbook, every field, in the order a trade meets them — read-only ── */}
          <div className="space-y-4">
            <PlaybookBlock label="In one line">{setup.line ?? <None />}</PlaybookBlock>
            <PlaybookBlock label="Only when">
              {setup.preconditions.length > 0 ? <Bullets items={setup.preconditions} /> : <None />}
            </PlaybookBlock>
            <PlaybookBlock label="A buy is confirmed by">
              {setup.confirmation.length > 0 ? <Bullets items={setup.confirmation} /> : <None />}
            </PlaybookBlock>
            <FieldBlock label="Chase limit" field={setup.fields.chase} />
            <FieldBlock label="After a report" field={setup.fields.reportWindow} />
            <PlaybookBlock label="Size">{setup.sizing}</PlaybookBlock>
            <FieldBlock label="A buy expects" field={setup.fields.expects} />
            <FieldBlock label="Floor" field={setup.fields.floor} />
            <PlaybookBlock label="It failed when">
              {setup.failureSigns.length > 0 ? <Bullets items={setup.failureSigns} /> : <None />}
            </PlaybookBlock>
            <PlaybookBlock label="Its rules">
              {setup.rules.length > 0 ? <Bullets items={setup.rules} /> : <None />}
            </PlaybookBlock>
            <PlaybookTriggers setup={setup} />
          </div>

          {/* ── The numbers — this account's ──────────────────────────── */}
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Numbers
            </p>
            <div>
              {NUMBER_FIELDS.map((f) => {
                const changed = setup.numbers[f.key] !== setup.defaults[f.key];
                const fallback = setup.defaults[f.key];
                return (
                  <InfoRow
                    key={f.key}
                    label={f.label}
                    tooltip={f.help}
                    description={
                      changed
                        ? `The playbook's: ${fallback == null ? "none" : fallback} ${f.suffix}`
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-end gap-2">
                      {/* Same ghost number input the analyst settings sheet uses. */}
                      <Input
                        type="number"
                        inputMode="decimal"
                        step={f.step}
                        value={values[f.key]}
                        placeholder={f.nullable ? "none" : ""}
                        disabled={!canEdit || pending}
                        className={cn(GHOST_INPUT, "w-24 text-right tabular-nums")}
                        onChange={(e) =>
                          setValues((v) => ({ ...v, [f.key]: e.target.value }))
                        }
                        aria-label={f.label}
                      />
                      <span className="w-16 shrink-0 text-xs text-muted-foreground">
                        {f.suffix}
                      </span>
                    </div>
                  </InfoRow>
                );
              })}
            </div>
          </div>

          {canEdit ? (
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => submit(setup.defaults)}
                disabled={pending || setup.overridden.length === 0}
              >
                Reset to the playbook
              </Button>
              <Button size="sm" onClick={save} disabled={pending || !dirty}>
                Save
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Only the account owner can change these numbers.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── List ─────────────────────────────────────────────────────────────────────

export function PlaybookSetupsForm({
  initial,
  canEdit,
}: {
  initial: PlaybookSetupView[];
  canEdit: boolean;
}) {
  const [setups, setSetups] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = setups.find((s) => s.id === openId) ?? null;

  return (
    <>
      {setups.map((s) => (
        <SetupRow key={s.id} setup={s} onOpen={() => setOpenId(s.id)} />
      ))}
      {open ? (
        <SetupSheet
          // Remount on setup change so the inputs start from that setup's values.
          key={open.id}
          setup={open}
          canEdit={canEdit}
          open
          onOpenChange={(v) => !v && setOpenId(null)}
          onSaved={(v) =>
            setSetups((list) => list.map((x) => (x.id === v.id ? v : x)))
          }
        />
      ) : null}
    </>
  );
}
