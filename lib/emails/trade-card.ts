/**
 * Shared trade-email card primitive.
 *
 * One render path for all four trade emails (proposal-pending buy / sell,
 * trade-opened, trade-closed). The visual language mirrors the in-app
 * /trades/[id] page:
 *
 *   - Header sits OUTSIDE the card: the "Hindsight Agent" eyebrow with Live
 *     or Paper (a dot and the word) at its right, then the h1. A proposal's
 *     h1 is the app's own sentence ("Proposal · Buy 7 shares of MA,
 *     $4,554.43 cost", proposalHeadline), the same as its subject.
 *
 *   - Stock row: logo + ticker on the left, current price on the right
 *     (entry → current for sales). The sale gain pill sits inline next to
 *     the ticker. There is no separate "Sold" status badge on the row.
 *
 *   - Key/value rows: left label `light gray`, right value
 *     `near-black + medium weight + tabular-nums`. Same rhythm as the
 *     InfoRow primitive in the app.
 *
 *   - Reasoning: full-width prose under a small uppercase label. No
 *     left/right split — long sentences need the width.
 *
 *   - CTA: footer banner with copy on the left and an Open button on the
 *     right that links into Hindsight.
 *
 *   - Footer: legal/automated-message line.
 *
 * Color tokens (TRADE_CARD_COLORS) mirror the app's CSS variables — emerald
 * for positive, red for negative, slate for muted, neutral grays for chrome.
 * Padding is intentionally lighter than the previous templates' 20px — the
 * user runs the app at much tighter row density.
 */

import { waitsUntilWords } from "@/lib/proposals/card-life";

// ─── Tokens ──────────────────────────────────────────────────────────────────
// Email-safe hex equivalents of the app's CSS oklch() variables (see
// app/globals.css). Email clients don't reliably support oklch() — Gmail
// + modern Apple Mail do, Outlook desktop on Windows doesn't — so we
// flatten to hex at the source. Values were computed by feeding the live
// `:root { --positive: oklch(...) }` triples through the OKLCH→sRGB
// conversion; re-run the script in lib/emails/trade-card.ts comments if
// the brand palette ever shifts. (The script lives in git history at
// commit time — see the trade-card recolor commit.)
//
// IMPORTANT: do NOT swap these for Tailwind's emerald-500 / red-500 / etc.
// Those colors look "modern web" but they are NOT the Hindsight brand
// palette; the user runs a warm-toned theme (oklch hues ~107° for grays,
// ~144° for green, ~12° for red) that emerald/slate cool against.

export const TRADE_CARD_COLORS = {
  pageBg: "#ffffff",        // --background
  cardBg: "#ffffff",        // --card
  cardBorder: "#e8e8e3",    // --border
  rowBorder: "#ebebe8",     // slightly subtler than --border for inner divides
  textPrimary: "#0c0c09",   // --foreground (warm near-black)
  textMuted: "#7c7c67",     // --muted-foreground (warm brown-gray)
  textFaint: "#a6a699",     // halfway between muted and border
  chipBg: "#f4f4f0",        // --muted / --accent
  chipText: "#484840",      // mid-tone foreground for chip text
  logoBg: "#f9f9f6",        // a hair lighter than --muted for inset wells
  // Brand red/green badge pattern — mirrors `bg-positive/10 text-positive`
  // and `bg-negative/10 text-negative` used everywhere in the app (TradeRow,
  // PnlBadge, dashboard widgets). The background is a 10% tint of the brand
  // hue over white; text uses the full brand color at saturation. Source of
  // truth: lib/utils.ts PNL_HEX. Don't drift these values — if the app
  // brand shifts, recompute via the OKLCH→sRGB script + 10% white mix and
  // update both PNL_HEX and here together.
  positive: "#24AF54",      // --positive
  positiveBg: "#e9f7ee",    // bg-positive/10 over white
  negative: "#FC7029",      // --negative
  negativeBg: "#fff1ea",    // bg-negative/10 over white
  // PROPOSED badge — same pattern as LIVE (light tint + saturated brand
  // text, NO border). Warm yellow at hue 85° matches the rest of the
  // warm-toned palette. Border removed per design — the tinted bg is
  // signal enough; outlines read as "stock SaaS" against the rest of
  // the email which uses fill-only badges.
  amber: "#bb8500",         // saturated warm yellow text
  amberBg: "#f8f3e6",       // 10% tint of amber over white
  // LIVE badge reuses the negative red so it pops the same as a loss in
  // the rest of the UI. Same tint, same brand red text — uniform pattern.
  liveBg: "#fff1ea",
  liveText: "#FC7029",
} as const;

// ─── Types ───────────────────────────────────────────────────────────────────

export type TradeAction = "BUY" | "SELL";
export type TradeTense = "PROPOSAL" | "EXECUTED";

export interface TradeCardData {
  /** Whose decision this is. */
  analystName: string;

  /** BUY = entry/add; SELL = exit/trim. Drives Bought/Sold/Shorted/Covered verb + the Sell if below vs Exit row. */
  action: TradeAction;
  /** PROPOSAL pre-fills "Est." prefixes + the yellow Proposed badge. EXECUTED uses past tense. */
  tense: TradeTense;

  /** LONG/SHORT controls Bought-vs-Shorted, Sold-vs-Covered. */
  direction: "LONG" | "SHORT";
  /** Paper/Live badge in the header. */
  environment: "PAPER" | "LIVE";

  /** Ticker symbol; rendered uppercase. */
  ticker: string;
  /** Optional human name (e.g. "Marvell Technology"). When present, shown under the ticker. */
  tickerName?: string | null;

  qty: number;

  /** For BUY: the executed/proposed entry price. For SELL: the original entry price (anchor for gain calc). */
  entryPrice: number;
  /** For SELL: the realized/proposed exit price. For BUY: omit. */
  exitPrice?: number;
  /** Live mid quote — shown on the right of the stock row. Defaults to entry/exit when omitted. */
  currentPrice?: number | null;
  /** For BUY only — the order's own sell price, the "Sell if below" row. */
  stopLoss?: number | null;

  /** Always rendered. For BUY = qty * entry; for SELL = qty * exit. Caller computes. */
  marketValue: number;

  /** For SELL only — realized $ + %. The card shows the % inline on the header and the $ in the rows. */
  realizedPnl?: number | null;
  realizedPnlPct?: number | null;

  openedAt?: Date | null;
  closedAt?: Date | null;

  /** Full-width body text under a "Reasoning" label. Truncated at 480 chars for email clients. */
  reasoning?: string | null;

  /** The close the card waits until (lib/proposals/card-life.ts), shown in the CTA footer copy. */
  expiresAt?: Date | null;

  /** The day's move, percent, beside the price in the stock row (the app's sheet header). */
  dayPct?: number | null;
  /** The title, when the caller has the app's sentence for it (a proposal's: proposalHeadline). */
  title?: string | null;
  /** The order it sends: "Limit $236.40, Day". */
  orderWords?: string | null;

  /** Destination of the Open button. Required. */
  hindsightUrl: string;
}

// ─── URL helpers ─────────────────────────────────────────────────────────────

/**
 * Absolute base URL for email links. Picks the first available signal:
 * NEXT_PUBLIC_APP_URL (set explicitly in prod), VERCEL_URL (auto-set on
 * Vercel deploys), or the production fallback.
 */
export function appBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_URL;
  if (vercel) return vercel.startsWith("http") ? vercel : `https://${vercel}`;
  return "https://hindsight.app";
}

export function tradeDetailUrl(positionId: string): string {
  return `${appBaseUrl()}/trades/${positionId}`;
}

export function tradesIndexUrl(): string {
  return `${appBaseUrl()}/trades`;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}

function fmtPrice(n: number): string {
  return `$${n.toFixed(2)}`;
}

function fmtMoney(n: number): string {
  return `$${Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtSignedMoney(n: number): string {
  const sign = n >= 0 ? "+" : "−";
  return `${sign}${fmtMoney(n)}`;
}

function fmtSignedPct(n: number): string {
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fmtDateShort(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}


/** Bought/Shorted/Sold/Covered — past tense for executed, present for proposal. */
function verbForHeader(data: TradeCardData): string {
  const { action, tense, direction } = data;
  if (tense === "PROPOSAL") {
    if (action === "BUY") return direction === "LONG" ? "wants to buy" : "wants to short";
    return direction === "LONG" ? "wants to sell" : "wants to cover";
  }
  if (action === "BUY") return direction === "LONG" ? "bought" : "shorted";
  return direction === "LONG" ? "sold" : "covered";
}

// ─── Render ──────────────────────────────────────────────────────────────────

export function renderTradeCard(d: TradeCardData): string {
  const C = TRADE_CARD_COLORS;
  const isSell = d.action === "SELL";
  const isProposal = d.tense === "PROPOSAL";
  const isLive = d.environment === "LIVE";

  const verb = verbForHeader(d);
  const pnlPct = d.realizedPnlPct;
  const pnlColor =
    pnlPct == null ? C.textMuted : pnlPct >= 0 ? C.positive : C.negative;
  const pnlBg = pnlPct == null ? C.chipBg : pnlPct >= 0 ? C.positiveBg : C.negativeBg;

  const gainPhrase =
    isSell && pnlPct != null
      ? ` for <span style="color:${pnlColor};font-variant-numeric:tabular-nums;">${fmtSignedPct(pnlPct)}</span>`
      : "";

  // Stock-row right side: SELL shows entry → current; BUY shows current only.
  const currentPrice = d.currentPrice ?? (isSell ? d.exitPrice : d.entryPrice) ?? d.entryPrice;
  const dayMove =
    d.dayPct != null
      ? ` <span style="margin-left:6px;color:${d.dayPct >= 0 ? C.positive : C.negative};font-weight:600;font-variant-numeric:tabular-nums;">${fmtSignedPct(d.dayPct)}</span>`
      : "";
  const priceNow = `<span style="color:${C.textPrimary};font-weight:600;font-variant-numeric:tabular-nums;">${fmtPrice(currentPrice)}</span>${dayMove}`;
  // The price and the day, as the app's sheet header; a sale without the day keeps entry → now.
  const rightSide =
    isSell && d.dayPct == null
      ? `<span style="color:${C.textFaint};font-variant-numeric:tabular-nums;">${fmtPrice(d.entryPrice)} →</span> ${priceNow}`
      : priceNow;

  // Stock-row left side: ticker + (sale) inline gain pill.
  const inlineGainPill =
    isSell && pnlPct != null
      ? `<span style="margin-left:10px;display:inline-block;padding:2px 8px;border-radius:999px;background:${pnlBg};color:${pnlColor};font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;">${fmtSignedPct(pnlPct)}</span>`
      : "";

  // Logo via Parqet — same source the in-app StockLogo uses.
  const logoUrl = `https://assets.parqet.com/logos/symbol/${encodeURIComponent(d.ticker)}`;

  // ── The eyebrow's right side: Live or Paper, a dot and the word, as the app's nav says it ──
  const envMark = `<span style="display:inline-block;width:6px;height:6px;border-radius:999px;background:${isLive ? C.liveText : C.textFaint};vertical-align:middle;margin-right:6px;"></span><span style="vertical-align:middle;">${isLive ? "Live" : "Paper"}</span>`;

  // ── Key/value rows ─────────────────────────────────────────────────────────

  const rows: Array<{ label: string; value: string; color?: string }> = [];
  // A proposal's title already says the shares and the dollars, and the stock row the price.
  if (!isProposal) {
    rows.push({ label: "Shares", value: d.qty.toLocaleString() });
    rows.push({ label: "Paid", value: fmtPrice(d.entryPrice) });
  }
  if (isSell) {
    if (!isProposal) rows.push({ label: "Exit", value: d.exitPrice != null ? fmtPrice(d.exitPrice) : "—" });
  } else if (d.stopLoss != null) {
    // The order's own sell price, said as the trigger it becomes. "Target" is Wall Street's word.
    rows.push({ label: "Sell if below", value: fmtPrice(d.stopLoss), color: C.negative });
  }
  if (isProposal && d.orderWords) rows.push({ label: "Order", value: escapeHtml(d.orderWords) });
  if (!isProposal) rows.push({ label: "Market value", value: fmtMoney(d.marketValue) });
  if (isSell && d.realizedPnl != null) {
    rows.push({
      label: isProposal ? "Est. P&L" : "Realized P&L",
      value: `${fmtSignedMoney(d.realizedPnl)}${pnlPct != null ? ` (${fmtSignedPct(pnlPct)})` : ""}`,
      color: pnlColor,
    });
  }

  // Dates row — single date for buy, opened → closed timeline for sell.
  let dateValue = "—";
  if (isSell && d.openedAt && d.closedAt) {
    dateValue = `${fmtDateShort(d.openedAt)} → ${fmtDateShort(d.closedAt)}`;
  } else if (isSell && d.closedAt) {
    dateValue = fmtDate(d.closedAt);
  } else if (d.openedAt) {
    dateValue = fmtDate(d.openedAt);
  }
  // A proposal is today's, and its footer says how long it waits.
  if (!isProposal) rows.push({ label: isSell ? "Dates" : "Date", value: dateValue });

  // ── Reasoning row (vertical key/value) ─────────────────────────────────────
  // Renders inline as the last row of the stats table — same divider rhythm
  // as the other rows, but with the label on top and the prose below
  // (full-width). No tinted banner box; the user explicitly wanted it to
  // read as just-another-row, vertical.
  const hasReasoning = !!d.reasoning;
  const reasoningRow = hasReasoning
    ? `<tr><td colspan="2" style="padding:12px 0 8px;font-size:13px;">
        <p style="margin:0 0 6px;color:${C.textMuted};">Reasoning</p>
        <p style="margin:0;color:${C.textPrimary};line-height:1.55;">${escapeHtml(truncate(d.reasoning!, 700))}</p>
      </td></tr>`
    : "";

  const rowsHtml = rows
    .map((r, i) => {
      // Border below every row EXCEPT the visually last one. Reasoning, when
      // present, becomes the last visible row — so the regular rows all get
      // a bottom border in that case.
      const isLastVisible = !hasReasoning && i === rows.length - 1;
      const border = isLastVisible ? "" : `border-bottom:1px solid ${C.rowBorder};`;
      const valueColor = r.color ?? C.textPrimary;
      return `<tr>
        <td style="padding:8px 0;${border}font-size:13px;color:${C.textMuted};">${r.label}</td>
        <td style="padding:8px 0;${border}font-size:13px;font-weight:600;text-align:right;color:${valueColor};font-variant-numeric:tabular-nums;">${r.value}</td>
      </tr>`;
    })
    .join("");

  // ── CTA banner ─────────────────────────────────────────────────────────────
  const ctaCopy = isProposal
    ? `Open Hindsight to approve or reject this proposal${
        d.expiresAt
          ? `. ${waitsUntilWords(d.expiresAt)}.`
          : "."
      }`
    : isSell
      ? "Open Hindsight to review the closed position."
      : "Open Hindsight to review the new position.";

  const ctaButtonLabel = isProposal ? "Review" : "Open";

  const ctaBlock = `<div style="margin:18px 0 0;padding:12px 14px;background:${C.logoBg};border:1px solid ${C.cardBorder};border-radius:10px;">
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">
      <tr>
        <td style="font-size:13px;color:${C.textMuted};">${ctaCopy}</td>
        <td style="text-align:right;white-space:nowrap;">
          <a href="${escapeHtml(d.hindsightUrl)}" style="display:inline-block;padding:6px 14px;background:${C.textPrimary};color:${C.pageBg};font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">${ctaButtonLabel}</a>
        </td>
      </tr>
    </table>
  </div>`;

  // ── Compose ────────────────────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:${C.pageBg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:${C.textPrimary};">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">

    <!-- Header: who it's from and Live or Paper on one line, then the trade in the app's words. -->
    <div style="margin-bottom:18px;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.textFaint};">Hindsight Agent</td>
          <td style="padding:0;text-align:right;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.textFaint};">${envMark}</td>
        </tr>
      </table>
      <h1 style="margin:10px 0 0;font-size:20px;font-weight:700;line-height:1.3;color:${C.textPrimary};letter-spacing:-0.01em;">
        ${d.title ? escapeHtml(d.title) : `${escapeHtml(d.analystName)} ${escapeHtml(verb)} ${d.qty.toLocaleString()} shares of ${escapeHtml(d.ticker)}${gainPhrase}`}
      </h1>
    </div>

    <!-- Stock row -->
    <div style="background:${C.cardBg};border:1px solid ${C.cardBorder};border-radius:10px;padding:12px 14px;margin-bottom:10px;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;width:36px;vertical-align:middle;">
            <img src="${logoUrl}" alt="" width="28" height="28" style="display:block;border-radius:6px;background:${C.logoBg};border:1px solid ${C.cardBorder};" />
          </td>
          <td style="padding:0 12px;vertical-align:middle;">
            <span style="font-size:14px;font-weight:700;color:${C.textPrimary};letter-spacing:0.01em;">${escapeHtml(d.ticker)}</span>${inlineGainPill}
            ${d.tickerName ? `<div style="margin-top:1px;font-size:11px;color:${C.textMuted};">${escapeHtml(d.tickerName)}</div>` : ""}
          </td>
          <td style="padding:0;vertical-align:middle;text-align:right;font-size:13px;">
            ${rightSide}
          </td>
        </tr>
      </table>
    </div>

    <!-- Stats card -->
    <div style="background:${C.cardBg};border:1px solid ${C.cardBorder};border-radius:10px;padding:8px 14px;">
      <table style="width:100%;border-collapse:collapse;">
        ${rowsHtml}
        ${reasoningRow}
      </table>
    </div>


    ${ctaBlock}

    <!-- Footer -->
    <p style="margin:18px 0 0;font-size:12px;color:${C.textFaint};line-height:1.5;">
      Automated message from your Hindsight trading agent.${
        !isProposal
          ? ` Disable trade alerts per analyst on the analyst's settings page.`
          : ""
      }
    </p>
  </div>
</body>
</html>`;
}
