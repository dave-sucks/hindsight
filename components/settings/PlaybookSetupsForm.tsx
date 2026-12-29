"use client";

/**
 * The playbook, as a list of setups.
 *
 * One row per playbook — its name and how many triggers it has — and a sheet
 * behind each row for the detail and the editing. A playbook is its words and
 * its triggers, nothing else, and the sheet shows exactly those.
 * Same shape as every other list in the app: the row carries what you scan
 * for, the sheet carries everything else (see the thesis sheet and the
 * analyst configuration sheet). The row never edits.
 *
 * The words in the sheet are the playbook's and read-only, and so are its
 * triggers for now: the pills the thesis sheet draws, grouped by when each is
 * written. The floor trigger's closest distance is the account's: it sits on
 * its own label-left / value-right row (`InfoRow`, the same rows the thesis
 * sheet uses), shows the playbook's value underneath when this account has
 * changed it, and Save / Reset sit at the bottom of the sheet.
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
import { floorLineWords, PLACEHOLDER_NAMES, type Placeholder, type TemplateCondition, type TemplatePredicate } from "@/lib/agent/knowledge/setups";

/**
 * Every field of a playbook this page shows, by type (Dave, Dec 9: every playbook field shows on Settings → Playbook).
 * PlaybookSetupsForm.test checks each type has exactly these keys, so a new field fails until it is drawn here:
 * the words in the sheet; the id as each row's key, said by its name; each trigger's action, condition, reason, On fire and trim size in its
 * pill, and when it is written as its group's label; the floor trigger's line and closest distance in its own block.
 */
export const SHOWN = {
  words: ["name", "about", "qualifies", "howToRead", "rules", "expects"],
  setup: ["id", "words", "triggers"],
  template: ["action", "predicate", "rationale", "writtenOn", "fireMode", "trimPct", "floor"],
  floorLine: ["line", "closestAtr"],
} as const;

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
    label: "Closest to the buy",
    suffix: "ATR",
    help: "The floor trigger's closest distance under the buy: a floor closer than this many normal days' moves is inside the noise.",
    nullable: false,
    step: 0.25,
  },
];

const WRITTEN_LABEL: Record<WrittenOn, string> = { WATCH: "On a watch", PROPOSAL: "With the buy", FILL: "At the fill" };

/** "9 triggers" — the row's one-line shape. The widest stop is the analyst's, not the playbook's. */
function numbersSentence(setup: PlaybookSetupView): string {
  return `${setup.templates.length} trigger${setup.templates.length === 1 ? "" : "s"}`;
}

/** A chart key reads as its name ("{pivot}" → "the base's high"), the words a trigger's sentence gives it. */
function named(c: TemplateCondition): TemplateCondition {
  return typeof c.value === "string" ? { ...c, value: (PLACEHOLDER_NAMES[c.value] ?? c.value) as Placeholder } : c;
}
export function inWords(p: TemplatePredicate): When {
  return ("match" in p ? { ...p, conditions: p.conditions.map(named) } : named(p)) as unknown as When;
}

/** The playbook's triggers, read-only: one block per moment they are written, one row per action. */
function PlaybookTriggers({ setup }: { setup: PlaybookSetupView }) {
  return (
    <PlaybookBlock label="Triggers">
      {setup.templates.length === 0 ? <p className="text-muted-foreground">None of its own: the entry playbook's lines apply.</p> : null}
      <div className="space-y-3">
        {WRITTEN_ON.map((on) => {
          const mine = setup.templates.filter((t) => t.writtenOn === on);
          if (mine.length === 0) return null;
          return (
            <div key={on} className="space-y-1.5">
              <p className="text-xs text-muted-foreground">{WRITTEN_LABEL[on]}</p>
              {DIALOG_ACTIONS.filter((a) => mine.some((t) => t.action === a)).map((a) => (
                <PillRow key={a} action={a} held={on !== "WATCH"} specs={mine.filter((t) => t.action === a).map((t) => ({ action: t.action, when: inWords(t.predicate as TemplatePredicate), why: t.rationale, fireMode: t.fireMode, trimPct: t.trimPct }))} />
              ))}
            </div>
          );
        })}
      </div>
    </PlaybookBlock>
  );
}

// ── Row ──────────────────────────────────────────────────────────────────────
// Name on top, its triggers underneath, "Changed" when this account has moved
// something. The whole row opens the sheet.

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
          <span className="truncate text-sm font-medium">{setup.words.name}</span>
          {setup.overridden.length > 0 ? (
            <Badge variant="secondary">Changed</Badge>
          ) : null}
        </div>
        <p className="truncate text-xs text-muted-foreground tabular-nums">
          {numbersSentence(setup)}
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

/**
 * One playbook in full: its words, what a buy on it expects, its triggers, and
 * the floor trigger's closest distance. The Settings list opens it to edit the number; the Thesis tab opens it
 * read-only (canEdit false), the same sheet.
 */
export function PlaybookSheet({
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
  /** Absent: read-only (the Thesis tab), no save. */
  onSaved?: (v: PlaybookSetupView) => void;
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
        onSaved?.(saved);
        setValues(
          Object.fromEntries(
            NUMBER_FIELDS.map((f) => [
              f.key,
              saved.numbers[f.key] == null ? "" : String(saved.numbers[f.key]),
            ]),
          ),
        );
        toast.success(`${setup.words.name}: saved`);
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
          <SheetTitle>
            {setup.words.name}
          </SheetTitle>
          <SheetDescription>{setup.words.about}</SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-6">
          {/* ── The playbook's words — read-only ───────────────────────── */}
          <div className="space-y-4">
            {setup.words.qualifies.length > 0 ? (
              <PlaybookBlock label="What qualifies">
                <Bullets items={setup.words.qualifies} />
              </PlaybookBlock>
            ) : null}
            {setup.expects ? (
              <PlaybookBlock label="What it expects">
                <p className="tabular-nums">A buy expects {setup.expects}.</p>
              </PlaybookBlock>
            ) : null}
            {setup.words.howToRead.length > 0 ? (
              <PlaybookBlock label="How to read it">
                <Bullets items={setup.words.howToRead} />
              </PlaybookBlock>
            ) : null}
            {setup.words.rules.length > 0 ? (
              <PlaybookBlock label="Its rules">
                <Bullets items={setup.words.rules} />
              </PlaybookBlock>
            ) : null}
            <PlaybookTriggers setup={setup} />
          </div>

          {/* ── The floor trigger's closest distance — this account's; a playbook with no floor trigger shows none ── */}
          {setup.templates.some((t) => t.floor) ? (
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              The floor trigger
            </p>
            <div>
              {setup.templates.flatMap((t) => (t.floor ? [t.floor] : [])).map((f, i) => (
                <InfoRow key={`line-${i}`} label="If the buy names no floor">
                  <p className="text-right text-sm">Under {floorLineWords(f.line)}</p>
                </InfoRow>
              ))}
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
                        disabled={!canEdit || !onSaved || pending}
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

          ) : null}

          {!onSaved || !setup.templates.some((t) => t.floor) ? null : canEdit ? (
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
  openFirst,
}: {
  initial: PlaybookSetupView[];
  canEdit: boolean;
  /** A playbook to open on arrival: a suggestion's button names the one it would change. */
  openFirst?: string;
}) {
  const [setups, setSetups] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(() => (openFirst && initial.some((s) => s.id === openFirst) ? openFirst : null));
  const open = setups.find((s) => s.id === openId) ?? null;

  return (
    <>
      {setups.map((s) => (
        <SetupRow key={s.id} setup={s} onOpen={() => setOpenId(s.id)} />
      ))}
      {open ? (
        <PlaybookSheet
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
