"use client";

/**
 * ProposalActions — the one answer control for a pending trade proposal.
 *
 * Two small outline buttons: Reject (an X) and Accept (a check). The same
 * control everywhere a proposal shows: the trade banner on the sheet and the
 * trade page, and the agent chat's proposal rows. The homepage holdings table
 * and the /trades table have none: their rows open a page that does.
 *
 * Accept always opens the order first (the owner, 2026-11-30): the app's one
 * order ticket (expert review 1.13-5), filled in from the proposal and read
 * fresh: its shares, its type, limit or stop price and time in force
 * (components/trade/OrderTermsFields.tsx) and, on a buy, its "Sell if below".
 * Every part of the order is yours to change; a buy's shares and floor, and
 * any trade's terms. Its Accept sends the order with only what you changed, so
 * an order accepted as it came is the plain approve. Reject opens a dialog so the
 * principal can (optionally) type a reason the agent will read on its next
 * run. Both hit the existing routes:
 *   POST /api/proposals/[orderId]/approve  body: { quantity?, stopLoss? }
 *   POST /api/proposals/[orderId]/reject   body: { message?: string }
 *
 * On success the page server-refreshes so every other surface showing the
 * same Order picks up the new state; local `resolved` hides the control
 * immediately to prevent a double-submit.
 *
 * See docs/plans/TRADE_AS_PROPOSAL.md §6.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Check, X, Loader2 } from "lucide-react";
import { ThesisTriggersSection } from "@/components/agent/sheets/ThesisTriggersSection";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { EXECUTING_LABEL, EXECUTING_TOOLTIP } from "@/lib/trade-status";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { OrderTermsFields, draftOf, termsFromDraft, type TermsDraft } from "@/components/trade/OrderTermsFields";
import { MARKET_DAY, orderTermsProblem, termsWords, type OrderTerms } from "@/lib/trading/order-terms";

export interface ProposalActionsProps {
  orderId: string;
  /**
   * ISO expiry of the proposal. Past-expiry the control renders nothing
   * instead of a Review button that can only 410 — the
   * expiry cron sweeps every 30 min, so a proposal can be dead in the DB
   * while its row still says AWAITING_APPROVAL. Omitted = unknown, render
   * the button and let the server rule.
   */
  expiresAt?: string | null;
  /** Optional positioning class on the trigger (margins only — not styling). */
  className?: string;
  /** Accept as the primary button: the page card's foot (the owner, 2026-11-05). Reject stays outline. */
  accent?: boolean;
}

/** The proposal routes return `{ error, code }` JSON for known refusals, plain text otherwise. */
async function readApiError(
  res: Response,
): Promise<{ message: string; code?: string }> {
  const text = await res.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { error?: string; code?: string };
    if (body && typeof body.error === "string") {
      return { message: body.error, code: body.code };
    }
  } catch {
    /* not JSON */
  }
  return { message: text || `HTTP ${res.status}` };
}

const EXPIRED_TOAST =
  "This proposal expired before a decision landed. The analyst reads the expiry and can re-propose.";

/** The order as the proposal holds it, read when Accept opens. */
export type ProposedOrder = { intent: string; side: string; symbol: string; quantity: number | null; stopLoss: number | null; moveTo?: string | null; terms?: OrderTerms };

/** A buy or an add takes your size; a sale or a trim goes as proposed. */
const sharesEditable = (intent: string) => intent === "OPEN" || intent === "ADD";

/**
 * What Accept sends: only what you changed. An order accepted as it came is an
 * empty body, the plain approve, so nothing reads it as your edit (a size you
 * changed, or a sell price that becomes yours).
 */
export function acceptBody(order: ProposedOrder, shares: string, stop: string, terms?: OrderTerms): { quantity?: number; stopLoss?: number; terms?: OrderTerms } {
  const body: { quantity?: number; stopLoss?: number; terms?: OrderTerms } = {};
  if (terms && JSON.stringify(terms) !== JSON.stringify(order.terms ?? MARKET_DAY)) body.terms = terms;
  const q = Number(shares);
  if (sharesEditable(order.intent) && Number.isFinite(q) && q > 0 && q !== order.quantity) body.quantity = q;
  const s = Number(stop);
  if (order.intent === "OPEN" && Number.isFinite(s) && s > 0 && s !== order.stopLoss) body.stopLoss = s;
  return body;
}

/** The Accept dialog's title: what you are accepting. */
function acceptTitle(o: ProposedOrder | null): string {
  if (!o) return "Accept";
  if (o.intent === "OPEN") return o.side === "SELL" ? "Accept the short" : "Accept the buy";
  if (o.intent === "ADD") return "Accept the add";
  if (o.intent === "MOVE") return "Accept the move";
  return o.intent === "PARTIAL_CLOSE" ? "Accept the trim" : "Accept the sale";
}

export function ProposalActions({ orderId, expiresAt, className, accent = false }: ProposalActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<"approve" | "reject" | null>(null);
  const [resolved, setResolved] = useState<
    "approved" | "rejected" | "expired" | null
  >(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectMessage, setRejectMessage] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  // Inline trigger editing on reject — raise the stop, bump the target, add a
  // "down X%" alert right here, then reject with a note (TRIGGER_FOLLOWUPS #2).
  // Resolved from the proposal's paired thesis on open.
  const [rejectThesisId, setRejectThesisId] = useState<string | null>(null);
  const [rejectDirection, setRejectDirection] = useState<"LONG" | "SHORT" | null>(null);
  const [trigRefresh, setTrigRefresh] = useState(0);
  // Accept — the order read fresh on open (its shares and, on a buy, its sell
  // price), changed if the principal wants, then approved with the changes
  // applied before the Alpaca submit.
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptLoading, setAcceptLoading] = useState(false);
  const [order, setOrder] = useState<ProposedOrder | null>(null);
  const [editShares, setEditShares] = useState("");
  const [editStop, setEditStop] = useState("");
  const [editTerms, setEditTerms] = useState<TermsDraft>(draftOf(MARKET_DAY));
  const [acceptError, setAcceptError] = useState<string | null>(null);

  // One read of the proposal context, shared by Accept (reads the order) and
  // Reject (reads thesisId/direction).
  async function fetchProposalCtx(): Promise<{
    intent?: string;
    side?: string;
    symbol?: string;
    quantity?: number | null;
    stopLoss?: number | null;
    thesisId?: string | null;
    thesisDirection?: string | null;
    move?: { toAnalyst?: string } | null;
    terms?: OrderTerms;
  }> {
    const res = await fetch(`/api/proposals/${orderId}`);
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res.json();
  }

  async function openAccept() {
    setAcceptOpen(true);
    setAcceptError(null);
    setOrder(null);
    setAcceptLoading(true);
    try {
      const ctx = await fetchProposalCtx();
      setOrder({
        intent: ctx.intent ?? "OPEN",
        side: ctx.side ?? "BUY",
        symbol: ctx.symbol ?? "",
        quantity: ctx.quantity ?? null,
        stopLoss: ctx.stopLoss ?? null,
        moveTo: ctx.move?.toAnalyst ?? null,
        terms: ctx.terms ?? MARKET_DAY,
      });
      setEditShares(ctx.quantity != null ? String(ctx.quantity) : "");
      setEditStop(ctx.stopLoss != null ? String(ctx.stopLoss) : "");
      setEditTerms(draftOf(ctx.terms ?? MARKET_DAY));
    } catch (err) {
      setAcceptError(err instanceof Error ? err.message : String(err));
    } finally {
      setAcceptLoading(false);
    }
  }

  async function submitAccept() {
    if (!order) return;
    const isTrade = order.intent !== "MOVE";
    const terms = isTrade ? termsFromDraft(editTerms) : undefined;
    const shares = sharesEditable(order.intent) ? Number(editShares) : order.quantity;
    const bad = terms ? orderTermsProblem(terms, { quantity: Number.isFinite(shares) ? shares : null }) : null;
    if (bad) {
      setAcceptError(bad);
      return;
    }
    setPending("approve");
    setAcceptError(null);
    const body = acceptBody(order, editShares, editStop, terms);
    try {
      const res = await fetch(`/api/proposals/${orderId}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      // 202 = uncertain Alpaca submit; reconcile resolves it. Still a success for UI.
      if (!res.ok && res.status !== 202) {
        const { message, code } = await readApiError(res);
        if (code === "EXPIRED" || code === "NOT_AWAITING") {
          // EXPIRED: the row is still AWAITING_APPROVAL until the expiry cron
          // sweeps it, so a refresh alone would re-render the dead button; the
          // local "expired" overlay is the honest state.
          setAcceptOpen(false);
          if (code === "EXPIRED") {
            setResolved("expired");
            toast.error(EXPIRED_TOAST);
          } else {
            setPending(null);
            toast.error(`Already resolved: ${message}`);
          }
          router.refresh();
          return;
        }
        setAcceptError(message);
        setPending(null);
        return;
      }
      setAcceptOpen(false);
      setResolved("approved");
      router.refresh();
    } catch (err) {
      console.error(`[proposal-actions] approve ${orderId} failed:`, err);
      setAcceptError("Network error. Try again.");
      setPending(null);
    }
  }

  async function submitReject() {
    setPending("reject");
    setRejectError(null);
    try {
      const trimmed = rejectMessage.trim();
      const res = await fetch(`/api/proposals/${orderId}/reject`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(trimmed.length > 0 ? { message: trimmed } : {}),
      });
      if (!res.ok && res.status !== 202) {
        const { message } = await readApiError(res);
        throw new Error(message);
      }
      setRejectOpen(false);
      setRejectMessage("");
      setResolved("rejected");
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[proposal-actions] reject ${orderId} failed:`, err);
      setRejectError(msg);
      setPending(null);
    }
  }

  async function openReject() {
    setRejectOpen(true);
    setRejectError(null);
    // Resolve the paired thesis so we can offer inline trigger edits. Non-fatal:
    // reject still works as a plain note if this misses.
    try {
      const ctx = await fetchProposalCtx();
      setRejectThesisId(ctx.thesisId ?? null);
      setRejectDirection(
        ctx.thesisDirection === "SHORT"
          ? "SHORT"
          : ctx.thesisDirection === "LONG"
            ? "LONG"
            : null,
      );
    } catch {
      /* non-fatal */
    }
  }

  function closeRejectDialog(open: boolean) {
    if (open) {
      setRejectOpen(true);
      return;
    }
    if (pending === "reject") return; // don't allow close while submitting
    setRejectOpen(false);
    setRejectMessage("");
    setRejectError(null);
    setRejectThesisId(null);
    setRejectDirection(null);
  }

  // Past-expiry with no action taken yet: nothing to offer. Server stays the
  // authority — this only stops us offering a button whose every outcome is a
  // 410. No "Expired" word either: it sat where the row's P&L belongs.
  const lapsed =
    resolved == null && expiresAt != null && Date.parse(expiresAt) <= Date.now();

  if (resolved || lapsed) {
    // An approved order is not a finished thing — it is at Alpaca, waiting on
    // a fill. So this is the SAME shimmering "Executing" the trade block shows
    // once the server reports it, and the swap over the refresh is invisible.
    // It used to read "Approved" in a one-off emerald that is not the app's
    // green, as if the decision were the outcome.
    if (resolved === "approved") {
      return (
        <Tooltip>
          <TooltipTrigger
            render={<span className={cn("text-xs shimmer-text cursor-default", className)} />}
          >
            {EXECUTING_LABEL}
          </TooltipTrigger>
          <TooltipContent className="text-xs">{EXECUTING_TOOLTIP}</TooltipContent>
        </Tooltip>
      );
    }
    if (resolved !== "rejected") return null;
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>Rejected</span>
    );
  }

  return (
    <>
      {/* Two small outline controls (the owner's design, 2026-11-04): Reject with its X, then
          Accept with its check, which opens the order before it is sent (the owner, 2026-11-30). */}
      <div
        className={cn("flex items-center gap-1.5", className)}
        onClick={(e) => {
          // Trade rows are wrapped in a Link — don't navigate when answering a proposal.
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <Button
          variant="outline"
          size="xs"
          disabled={pending !== null}
          aria-label="Reject proposal"
          onClick={() => void openReject()}
        >
          {pending === "reject" ? <Loader2 className="animate-spin" /> : <X />}
          Reject
        </Button>
        <Button
          variant={accent ? "default" : "outline"}
          size="xs"
          disabled={pending !== null}
          aria-label="Accept proposal"
          onClick={() => void openAccept()}
        >
          {pending === "approve" ? <Loader2 className="animate-spin" /> : <Check />}
          Accept
        </Button>
      </div>

      {/*
        The Dialog renders into a portal at document.body, but React events
        from inside it still bubble through the React parent chain — which
        includes the trade-row's wrapping <Link>. Without this stop, clicking
        the textarea fires Next.js Link's onClick and navigates the page.
        stopPropagation on every event type Link could be listening to.
      */}
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Dialog open={rejectOpen} onOpenChange={closeRejectDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject proposal</DialogTitle>
            </DialogHeader>
            {/* The app's form field: label over input, `space-y-2` between —
                the same shape InputField and the other dialogs use. This was a
                DialogDescription paragraph explaining the field in prose, with
                a stored field name in it. */}
            <div className="space-y-2">
              <Label htmlFor="reject-note">Note to the analyst (optional)</Label>
              <Textarea
                id="reject-note"
                value={rejectMessage}
                onChange={(e) => setRejectMessage(e.target.value)}
                placeholder="e.g. just broke out — reconsider adding instead of selling"
                rows={4}
                maxLength={2000}
                disabled={pending === "reject"}
                autoFocus
              />
            </div>

            {/* Inline trigger editor — adjust the stop/target or add a "down X%"
                alert without leaving the dialog. Edits persist immediately via
                the trigger routes; the reject note is sent on Reject. */}
            {rejectThesisId ? (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Adjust triggers (optional)
                </p>
                <div className="max-h-64 overflow-y-auto">
                  <ThesisTriggersSection
                    thesisId={rejectThesisId}
                    editable
                    editableOnly
                    direction={rejectDirection}
                    refreshKey={trigRefresh}
                    onChanged={() => setTrigRefresh((k) => k + 1)}
                  />
                </div>
              </div>
            ) : null}

            {rejectError ? (
              <p className="text-xs text-destructive">{rejectError}</p>
            ) : null}
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => closeRejectDialog(false)}
                disabled={pending === "reject"}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => void submitReject()}
                disabled={pending === "reject"}
              >
                {pending === "reject" ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : null}
                Reject
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={acceptOpen}
          onOpenChange={pending === "approve" ? undefined : setAcceptOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{acceptTitle(order)}</DialogTitle>
              {order ? (
                <DialogDescription>
                  {order.intent === "MOVE"
                    ? `Move ${order.symbol} to ${order.moveTo ?? "the other analyst"}: its rules and sizing apply from now on. The stock's triggers stay as they are, the floor included, and its research agent files it under one of its playbooks. Nothing is bought or sold.`
                    : sharesEditable(order.intent)
                    ? `It goes as ${termsWords(order.terms ?? MARKET_DAY)}. Change any of it if you want; the analyst sees what you changed.`
                    : `${order.side === "BUY" ? "Buy back" : "Sell"} ${order.quantity} share${order.quantity === 1 ? "" : "s"} of ${order.symbol}, ${termsWords(order.terms ?? MARKET_DAY)}. Change the order if you want.`}
                </DialogDescription>
              ) : null}
            </DialogHeader>

            {acceptLoading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Loading proposal…
              </div>
            ) : order && order.intent !== "MOVE" ? (
              <div className="grid gap-4">
                {sharesEditable(order.intent) ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="proposal-edit-shares">Shares</Label>
                  <Input
                    id="proposal-edit-shares"
                    type="number"
                    inputMode="decimal"
                    value={editShares}
                    onChange={(e) => setEditShares(e.target.value)}
                    disabled={pending === "approve"}
                    autoFocus
                  />
                </div>
                ) : null}
                <OrderTermsFields id="proposal-terms" draft={editTerms} onChange={setEditTerms} disabled={pending === "approve"} />
                {order.intent === "OPEN" ? (
                  <div className="grid gap-1.5">
                    <Label htmlFor="proposal-edit-stop">Sell if below</Label>
                    <Input
                      id="proposal-edit-stop"
                      type="number"
                      inputMode="decimal"
                      value={editStop}
                      onChange={(e) => setEditStop(e.target.value)}
                      disabled={pending === "approve"}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {acceptError ? (
              <p className="text-xs text-destructive">{acceptError}</p>
            ) : null}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setAcceptOpen(false)}
                disabled={pending === "approve"}
              >
                Cancel
              </Button>
              <Button
                onClick={() => void submitAccept()}
                disabled={pending === "approve" || acceptLoading || !order}
              >
                {pending === "approve" ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Check />
                )}
                Accept
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
