"use client";

/**
 * A thesis as a card on its analyst's page (the owner, Dec 15, 2026): the app's one row on top (the logo, the ticker
 * and its dot, the name and status, the price and the day) and the opinion under it, cut to two lines. A click opens
 * the Thesis Sheet, where the rest is.
 */

import { useState } from "react";
import { StockRow } from "@/components/domain/stock-row";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";

export interface ThesisRowData {
  id: string;
  ticker: string;
  /** LONG | SHORT | null (a pass stores direction=null). */
  direction: string | null;
  /** The opinion, as the card shows it. */
  reasoningSummary: string;
  companyName?: string | null;
  currentPrice?: number | null;
  priceChange?: { amount: number; percent: number } | null;
  /** HOLDING, WATCHING, PROMOTED, PASSED or RETIRED. */
  status?: string;
}

const SHEET_STATUS = new Set(["HOLDING", "WATCHING", "PROMOTED", "RETIRED", "PASSED"]);
/** The row's status word for a stored status: a holding is "held", a watch "watch", the rest their own word. */
const ROW_STATUS: Record<string, string> = { HOLDING: "held", WATCHING: "watch" };

export function ThesisRow({ thesis: t }: { thesis: ThesisRowData }) {
  const [open, setOpen] = useState(false);
  const status = t.status ? (ROW_STATUS[t.status] ?? t.status.toLowerCase()) : null;
  return (
    <div className="rounded-lg border p-1">
      <StockRow
        ticker={t.ticker}
        name={t.companyName}
        status={status}
        price={t.currentPrice}
        dayPct={t.priceChange?.percent ?? null}
        onClick={() => setOpen(true)}
      />
      {t.reasoningSummary ? (
        // The padding sits on the wrapper: on the clamped paragraph it would show the cut third line.
        <div className="cursor-pointer px-1 pt-1 pb-1.5" onClick={() => setOpen(true)}>
          <p className="text-sm text-muted-foreground line-clamp-2">{t.reasoningSummary}</p>
        </div>
      ) : null}
      <ThesisSheet
        open={open}
        onOpenChange={setOpen}
        thesis_id={t.id}
        ticker={t.ticker}
        direction={t.direction === "LONG" || t.direction === "SHORT" ? t.direction : null}
        reasoning_summary={t.reasoningSummary}
        company_name={t.companyName}
        status={t.status && SHEET_STATUS.has(t.status) ? (t.status as "HOLDING" | "WATCHING" | "PROMOTED" | "RETIRED" | "PASSED") : undefined}
      />
    </div>
  );
}
