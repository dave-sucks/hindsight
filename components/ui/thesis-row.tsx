"use client";

/**
 * A thesis as the app's one card on its analyst's page: the stock's row on top, the opinion under it (two lines, the
 * rest a click away, in place). A click on the header opens the Thesis Sheet.
 */

import { useState } from "react";
import { StockCard } from "@/components/domain/stock-card";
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
    <>
      <StockCard
        ticker={t.ticker}
        name={t.companyName}
        status={status}
        price={t.currentPrice}
        dayPct={t.priceChange?.percent ?? null}
        onClick={() => setOpen(true)}
        body={t.reasoningSummary || null}
      />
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
    </>
  );
}
