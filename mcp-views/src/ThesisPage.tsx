/**
 * A stock's thesis, opened from its row or its card: the sheet's own pieces (components/domain/thesis-parts, thesis-fold)
 * drawn from the reply. The price is the read's; the chart, Activity, filings and the trade are a link away in Hindsight.
 */
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { READING_TEXT } from "@/components/domain/reading-text";
import { SectionLabel } from "@/components/domain/section-label";
import { Bullets, clean, Section, ThesisFold, type ThesisText } from "@/components/domain/thesis-fold";
import { StatusPill, StockRow } from "@/components/domain/thesis-parts";
import { Button } from "@/components/ui/button";
import { PriceChange } from "@/components/ui/price-change";
import { Skeleton } from "@/components/ui/skeleton";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import type { StockTableRow } from "@/lib/agent/stock-table";
import { formatCurrency } from "@/lib/format";
import { caseBullets } from "@/lib/thesis/case-bullets";
import { useHost } from "./host";
import { OpenInHindsight } from "./OpenInHindsight";

/** The stock table's status words (STATUS_WORD, lib/agent/stock-table-load.ts) as the status pill takes them. */
const STATUS: Record<string, string> = { held: "HOLDING", watch: "WATCHING", promoted: "PROMOTED", passed: "PASSED", sold: "RETIRED", dropped: "RETIRED", replaced: "RETIRED", retired: "RETIRED" };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** "2026-10-05 at $397.80" off the saved row, as the fold's labels take a date. */
function written(v: unknown): { at: string; price: number | null } | null {
  const w = v as { on?: unknown; price?: unknown } | null | undefined;
  return typeof w?.on === "string" ? { at: `${w.on}T12:00:00`, price: typeof w.price === "number" ? w.price : null } : null;
}

/** The thesis as the sheet's fold takes it, off the row get_stocks saved (lib/agent/tools/our-stocks.ts) or a save's card. */
export function thesisText(card: ThesisCardData, row: StockTableRow | null): ThesisText {
  const t = row?.thesis ?? {};
  return {
    outlook: str(t.outlook) as ThesisText["outlook"],
    outlookReason: str(t.outlookReason) ?? card.reasoning_summary ?? card.pass_reason ?? null,
    opinionWritten: written(t.opinionWritten),
    coreBelief: str(t.coreBelief),
    writtenUp: written(t.researchWritten),
    kpis: Array.isArray(t.kpis) ? t.kpis.filter((k): k is string => typeof k === "string") : [],
    conviction: str(t.conviction) as ThesisText["conviction"],
    convictionRationale: str(t.convictionRationale),
  };
}

function triggersOf(card: ThesisCardData, row: StockTableRow | null): string[] {
  if (row?.triggers?.length) return row.triggers;
  const saved = Array.isArray(row?.thesis?.triggers) ? row.thesis.triggers.map((t) => (t as { says?: string }).says) : [];
  return (saved.length ? saved : (card.triggers ?? [])).filter((t): t is string => Boolean(t));
}

const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;

/** What we hold and paid, in the read's own cells. */
function positionLine(card: ThesisCardData, row: StockTableRow | null): string | null {
  if (row?.shares && row.cost != null) return [`${row.shares} shares at ${formatCurrency(row.cost)}`, row.gainPct != null ? signed(row.gainPct) : null].filter(Boolean).join(" · ");
  return card.paid != null ? `Paid ${formatCurrency(card.paid)}` : null;
}

export function ThesisPage({ card, row: given, onBack }: { card: ThesisCardData; row: StockTableRow | null; onBack: () => void }) {
  const { readThesis } = useHost();
  const id = card.thesis_id;
  const [read, setRead] = useState<StockTableRow | null>(null);
  // A list read carries a line a stock, not its thesis: read this one in full where the host lets a view call the server.
  const missing = !given?.thesis && !card.reasoning_summary && Boolean(id && readThesis);
  const [loading, setLoading] = useState(missing);
  useEffect(() => {
    if (!missing || !id || !readThesis) return;
    let off = false;
    readThesis(id)
      .then((r) => !off && setRead(r as StockTableRow | null))
      .catch(() => {})
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
  }, [missing, id, readThesis]);

  const row = read ?? given;
  const text = thesisText(card, row);
  const triggers = triggersOf(card, row);
  const position = positionLine(card, row);
  const company = clean(str(row?.thesis?.company));
  const bear = caseBullets(row?.thesis?.bearCase);
  const has = Boolean(text.outlookReason || text.coreBelief || text.kpis?.length || text.convictionRationale);
  const ended = card.retired_reason ?? (row && STATUS[row.status] === "RETIRED" ? row.status.toUpperCase() : null);
  const status = row ? (STATUS[row.status] ?? "") : (card.status ?? "");

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
          <OpenInHindsight href={`/stocks/${card.ticker}`} />
        </div>
        {status ? (
          <div className="flex">
            <StatusPill status={status} retiredReason={ended} />
          </div>
        ) : null}
        <StockRow ticker={card.ticker} displayName={card.company_name ?? ""} />
        {row?.price != null ? (
          <div className="flex items-center gap-2">
            <span className="text-lg font-medium tabular-nums">{formatCurrency(row.price)}</span>
            {row.dayPct != null ? <PriceChange percentOnly dollarChange={row.dayPct} percentChange={row.dayPct} size="lg" /> : null}
          </div>
        ) : null}
        {position ? <p className="text-sm tabular-nums">{position}</p> : null}
      </div>

      {has ? (
        <ThesisFold state={text} playbook={null} />
      ) : loading ? (
        <div className="space-y-2">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-11/12" />
          <Skeleton className="h-5 w-3/4" />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">The thesis isn&apos;t in this answer. Open it in Hindsight.</p>
      )}

      {triggers.length > 0 ? (
        <Section label="Triggers">
          <Bullets items={triggers.map((t) => ({ text: t }))} />
        </Section>
      ) : null}

      {company ? (
        <div className="space-y-2">
          <SectionLabel>Company</SectionLabel>
          <p className={READING_TEXT.body}>{company}</p>
        </div>
      ) : null}

      {bear.length > 0 ? (
        <Section label="Bear case">
          <Bullets items={bear} />
        </Section>
      ) : null}
    </div>
  );
}
