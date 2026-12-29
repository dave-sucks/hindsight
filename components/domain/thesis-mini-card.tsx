"use client";

/**
 * ThesisMiniCard — the thesis card in the agent chat's carousel, the thesis
 * sheet in small (the owner, 2026-11-13). Top to bottom, each piece the
 * sheet's own:
 *   • the status pill
 *   • the stock row: logo, ticker, name (`StockRow`)
 *   • the live price and the day's move, one size
 *   • the position's line ("Holding 300 shares, $12,468.00 value") and its
 *     gain under it, the banner's two rows turned over so the day's move and
 *     the position's gain are not back to back
 *   • the belief, three lines
 *
 * It reads live state through useThesisCardData(thesis_id), the two
 * endpoints the open sheet uses, so the card and the sheet cannot disagree.
 * It falls back to the prop snapshot when the thesis is not saved yet (the
 * agent drawing it mid-run) or the read fails. A click opens the sheet.
 */

import { useState } from "react";
import { ThesisMiniCardFace } from "@/components/domain/thesis-mini-card-face";
import { tradeLine } from "@/components/domain/trade-summary";
import { ThesisSheet, type ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import { useThesisCardData } from "@/lib/hooks/use-thesis-card-data";

export function ThesisMiniCard({ thesis }: { thesis: ThesisCardData }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { state, quote } = useThesisCardData(thesis.thesis_id ?? null);

  const position = state?.position ?? null;
  const line = position
    ? tradeLine({
        position,
        pnl: quote?.positionPnl ?? null,
        pendingProposal: position.pendingProposal ?? null,
        direction: state?.direction === "SHORT" ? "SHORT" : state?.direction === "LONG" ? "LONG" : null,
        fills: state?.fills ?? [],
      })
    : null;

  return (
    <>
      <ThesisMiniCardFace thesis={thesis} state={state} quote={quote} line={line} loading={!state} onOpen={() => setSheetOpen(true)} />

      <ThesisSheet open={sheetOpen} onOpenChange={setSheetOpen} {...thesis} />
    </>
  );
}
