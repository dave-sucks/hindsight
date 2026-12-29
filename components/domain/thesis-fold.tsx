"use client";

/** The thesis sheet's text, drawn from the thesis alone: the opinion's fold, a labelled section, bullets. */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SourceCitation } from "@/components/ai-elements/inline-citation";
import { researchCitationSources } from "@/components/domain/analyst-consensus";
import { READING_TEXT } from "@/components/domain/reading-text";
import { SectionLabel } from "@/components/domain/section-label";
import { ConvictionChip, OutlookChip, type Conviction } from "@/components/domain/thesis-parts";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import type { CaseBullet } from "@/lib/thesis/case-bullets";
import { stripCitationTags } from "@/lib/thesis/clean-text";
import type { ThesisDossier } from "@/lib/types/thesis-sheet";
import { cn } from "@/lib/utils";

/** The parts of a thesis the fold draws. */
export type ThesisText = Pick<ThesisDossier, "outlook" | "outlookReason" | "opinionWritten" | "coreBelief" | "writtenUp" | "kpis" | "conviction" | "convictionRationale">;

/**
 * "Nov 25 at $569.30": when a part of the thesis was written and the stock's
 * price then, for its label ("Opinion as of …", "Core belief · Written …").
 * Null without a date.
 */
function writtenAt(written: { at: string; price: number | null } | null | undefined): string | null {
  const at = written ? new Date(written.at) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const day = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${day}${written?.price != null ? ` at ${formatCurrency(written.price)}` : ""}`;
}


/** A labelled section, exposed on the tab. */
export function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <SectionLabel>{label}</SectionLabel>
      {children}
    </div>
  );
}

/** A sentence as the Writer stored it: the citation tags removed, a **bold** lead drawn bold. */
function Prose({ text }: { text: string }) {
  const parts = stripCitationTags(text).split("**");
  if (parts.length < 3) return <>{parts.join("")}</>;
  return <>{parts.map((part, i) => (i % 2 === 1 ? <strong key={i} className="font-medium">{part}</strong> : part))}</>;
}

/** Bullets, each with its source pill when it names one. */
export function Bullets({ items }: { items: ReadonlyArray<CaseBullet> }) {
  return (
    <ul className="space-y-1.5">
      {items.map((b, i) => (
        <li key={i} className={cn("flex gap-2", READING_TEXT.body)}>
          <span className="text-muted-foreground/50 select-none">•</span>
          <span className="flex-1">
            <Prose text={b.text} />
            {b.citation ? (
              <>
                {" "}
                <SourceCitation sources={researchCitationSources([b.citation])} />
              </>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Writer text for the sheet: the citation tags removed; null when empty. */
export function clean(v: string | null | undefined): string | null {
  return v?.trim() ? stripCitationTags(v) : null;
}

/** "Medium" from "MEDIUM". */
function titleCase(v: string): string {
  return `${v.charAt(0)}${v.slice(1).toLowerCase()}`;
}

/** How tall the fold stands closed (the playbook banner under the opinion included), and how much more it must hold to fold at all (a line or two shows whole). */
const FOLD_CLOSED_PX = 600;
const FOLD_SLACK_PX = 48;

/**
 * The Thesis tab's fold (the owner's design, 2026-12-04): what the analyst
 * thinks, in one piece. Its label says when the opinion was written and the
 * price then, with the outlook and the conviction at the right; the opinion is
 * the outlook's reason, so neither chip has a tooltip. Under it: the opinion,
 * its first paragraph in the tab's one large style and the rest in the body
 * style (READING_TEXT); the stock's playbook, the strategy the opinion trades by
 * (the owner, 2026-12-17); the core belief and the KPIs that test it; the
 * conviction's reason under its level, all in the body style. Closed, it shows its first part over a
 * fade; the fade and the button under it open the rest, the height easing open,
 * and Show less brings the label back into view. Every paragraph is the analyst's own.
 */
export function ThesisFold({ state, playbook }: { state: ThesisText; playbook: ReactNode }) {
  const [lead, ...rest] = (state.outlookReason ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const belief = clean(state.coreBelief);
  const kpis = (state.kpis ?? []).filter(Boolean).map((text) => ({ text }));
  const conviction = (state.conviction ?? null) as Conviction | null;
  const reason = clean(state.convictionRationale);
  const opinionAt = writtenAt(state.opinionWritten);
  const beliefAt = writtenAt(state.writtenUp);

  const [open, setOpen] = useState(false);
  // The content's whole height, measured unclipped: the fold eases open to it.
  const [full, setFull] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => setFull(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const folds = full > FOLD_CLOSED_PX + FOLD_SLACK_PX;
  const toggle = () => {
    if (open) {
      // Closing from far down: bring the label back, so the reader is where the fold starts.
      const top = rootRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    setOpen((o) => !o);
  };

  const chips =
    state.outlook || conviction ? (
      <div className="flex items-center gap-1.5">
        <OutlookChip outlook={state.outlook} />
        <ConvictionChip conviction={conviction} />
      </div>
    ) : null;

  return (
    <div ref={rootRef} className="scroll-mt-16 space-y-3">
      {/* The label left and the chips right; where they don't fit on one line, the chips wrap under the label. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionLabel>
          <span className="whitespace-nowrap tabular-nums">{opinionAt ? `Opinion as of ${opinionAt}` : "Opinion"}</span>
        </SectionLabel>
        {chips}
      </div>
      <div
        id={bodyId}
        className="relative overflow-hidden transition-[max-height] duration-300 ease-out motion-reduce:transition-none"
        style={folds ? { maxHeight: open ? full : FOLD_CLOSED_PX } : undefined}
      >
        <div ref={innerRef} className="space-y-8">
          {lead ? (
            <div className="space-y-3">
              <p className={READING_TEXT.lead}>
                <Prose text={lead} />
              </p>
              {rest.map((p, i) => (
                <p key={i} className={READING_TEXT.body}>
                  <Prose text={p} />
                </p>
              ))}
            </div>
          ) : null}

          {playbook}

          {belief ? (
            <div className="space-y-2">
              <SectionLabel>
                <span className="tabular-nums">{beliefAt ? `Core belief · Written ${beliefAt}` : "Core belief"}</span>
              </SectionLabel>
              <p className={READING_TEXT.body}>{belief}</p>
            </div>
          ) : null}

          {kpis.length > 0 ? (
            <Section label="KPIs">
              <Bullets items={kpis} />
            </Section>
          ) : null}

          {reason ? (
            <Section label={conviction ? `Conviction · ${titleCase(conviction)}` : "Conviction"}>
              <p className={READING_TEXT.body}>{reason}</p>
            </Section>
          ) : null}
        </div>
        {/* The fade over the clipped edge opens the fold too; the button under it is the control a keyboard reaches. */}
        {folds && !open ? (
          <div
            aria-hidden
            onClick={() => setOpen(true)}
            className="absolute inset-x-0 bottom-0 h-20 cursor-pointer bg-gradient-to-t from-background from-35% to-transparent"
          />
        ) : null}
      </div>
      {folds ? (
        // Closed, the button sits on the fade's foot, not under it.
        <div className={cn("relative flex justify-center", !open && "-mt-7")}>
          <Button variant="ghost" size="xs" onClick={toggle} aria-expanded={open} aria-controls={bodyId}>
            {open ? "Show less" : "Show more"}
            <ChevronDown data-icon="inline-end" className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
