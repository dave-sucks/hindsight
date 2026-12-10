import { cn } from "@/lib/utils";
import { formatSignedCurrency } from "@/lib/format";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";

/**
 * PriceChange — the header-scale "$delta ↗ X%" element used everywhere a
 * price or portfolio equity change is surfaced in a primary view (dashboard
 * header, stock-detail header, trade-detail header).
 *
 * Single source of truth for:
 *   • which arrow icon is used for up vs. down (ArrowUpRight / ArrowDownRight)
 *   • color semantics (text-positive / text-negative)
 *   • spacing + tabular-nums + explicit sign on the dollar delta
 *
 * Sibling to `PnlBadge` (components/ui/pnl-badge.tsx) — the small chip-style
 * variant for table rows. Use this one for large header contexts; use
 * PnlBadge for inline table cells.
 */

interface PriceChangeProps {
  /** Dollar delta (e.g. +13.25 means +$13.25). Sign drives color + arrow. */
  dollarChange: number;
  /**
   * Percent change as a number (e.g. 14.16 for 14.16%). If null, the percent
   * is omitted and only the dollar change + arrow render.
   */
  percentChange?: number | null;
  /**
   * Visual size. Keep in sync with the surrounding header text:
   *   "xl"  → matches text-xl font-semibold header (dashboard, trade detail)
   *   "lg"  → beside a text-lg price (the stuck stock row)
   *   "base" → one size down; used for the mobile-collapsed row
   *   "sm"  → inline cell / subheader
   *   "xs"  → a timeline row's right rail, beside a text-xs price
   *   "inherit" → no size of its own: the row it sits in sets the text size
   *     once and the arrow follows at 1em (the position banner's row)
   */
  size?: "xl" | "lg" | "base" | "sm" | "xs" | "inherit";
  /** Hide the dollar prefix and show only the percentage. Rare. */
  percentOnly?: boolean;
  /**
   * Render the arrow to the LEFT of the value instead of the right. Used in
   * the coverage table's Gain column where the order reads "↗ +$X" so the
   * arrow leads into the dollar rather than sitting between it and the badge.
   */
  arrowFirst?: boolean;
  className?: string;
}

export function PriceChange({
  dollarChange,
  percentChange = null,
  size = "xl",
  percentOnly = false,
  arrowFirst = false,
  className,
}: PriceChangeProps) {
  const isUp = dollarChange >= 0;
  const colorClass = isUp ? "text-positive" : "text-negative";

  // Size mapping — text size for the whole element; arrow size tracks it.
  const sizeCls =
    size === "inherit" ? null : size === "xl" ? "text-xl" : size === "lg" ? "text-lg" : size === "base" ? "text-base" : size === "sm" ? "text-sm" : "text-xs";
  const iconCls =
    size === "inherit" ? "size-[1em]" : size === "xl" ? "h-5 w-5" : size === "lg" ? "size-4.5" : size === "base" ? "h-4 w-4" : size === "sm" ? "h-3.5 w-3.5" : "h-3 w-3";

  const Arrow = isUp ? ArrowUpRight : ArrowDownRight;

  // Both dollar and percent render as absolute values — the arrow icon +
  // color already convey direction, so a "-5.00% ↘" double-encodes. Sign
  // shown only on the dollar prefix (+$X / -$X), with the thousands comma every
  // other amount on the page has (formatSignedCurrency: "+$2,795.39", not "+$2795.39").
  const dollarText = formatSignedCurrency(dollarChange);
  const percentText =
    percentChange != null ? `${Math.abs(percentChange).toFixed(2)}%` : null;

  if (arrowFirst) {
    return (
      <span
        className={cn(
          sizeCls,
          "tabular-nums inline-flex items-center gap-1.5",
          colorClass,
          className,
        )}
      >
        <Arrow className={iconCls} />
        {/* Each its own item, so the gap falls between the arrow, the dollars and the percent. */}
        {!percentOnly ? <span>{dollarText}</span> : null}
        {percentText ? <span>{percentText}</span> : null}
      </span>
    );
  }

  return (
    <span
      className={cn(
        sizeCls,
        "tabular-nums inline-flex items-center gap-2",
        colorClass,
        className,
      )}
    >
      {!percentOnly && dollarText}
      <span className="inline-flex items-center">
        <Arrow className={iconCls} />
        {percentText ?? ""}
      </span>
    </span>
  );
}
