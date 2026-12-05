"use client";

/**
 * The order's part of the ticket (expert review 1.13-5): its type, its limit or
 * stop price, and how long it works. One set of fields for the app's one
 * ticket: a card's Accept and the Trade button both render it, and both send
 * what it holds (lib/trading/order-terms.ts). How long a card waits for you is
 * a different thing, and never shown here.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ORDER_TYPES,
  ORDER_TYPE_WORDS,
  TIMES_IN_FORCE,
  TIME_IN_FORCE_WORDS,
  type OrderTerms,
  type OrderType,
  type TimeInForce,
} from "@/lib/trading/order-terms";

/** The fields as typed: prices are text until sent. */
export type TermsDraft = { type: OrderType; limit: string; stop: string; timeInForce: TimeInForce };

export const draftOf = (t: OrderTerms): TermsDraft => ({
  type: t.type,
  limit: t.limitPrice != null ? t.limitPrice.toFixed(2) : "",
  stop: t.stopPrice != null ? t.stopPrice.toFixed(2) : "",
  timeInForce: t.timeInForce,
});

export const termsFromDraft = (d: TermsDraft): OrderTerms => {
  const n = (s: string) => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : null);
  return { type: d.type, limitPrice: n(d.limit), stopPrice: n(d.stop), timeInForce: d.timeInForce };
};

const usesLimit = (t: OrderType) => t === "LIMIT" || t === "STOP_LIMIT";
const usesStop = (t: OrderType) => t === "STOP" || t === "STOP_LIMIT";

export function OrderTermsFields({
  id,
  draft,
  onChange,
  disabled,
}: {
  /** Prefix for the fields' ids. */
  id: string;
  draft: TermsDraft;
  onChange: (d: TermsDraft) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-type`}>Order type</Label>
          <Select
            value={draft.type}
            onValueChange={(v) => v && onChange({ ...draft, type: v as OrderType })}
            items={ORDER_TYPES.map((t) => ({ value: t, label: ORDER_TYPE_WORDS[t] }))}
            disabled={disabled}
          >
            <SelectTrigger id={`${id}-type`} width="full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ORDER_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {ORDER_TYPE_WORDS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-tif`}>Time in force</Label>
          <Select
            value={draft.timeInForce}
            onValueChange={(v) => v && onChange({ ...draft, timeInForce: v as TimeInForce })}
            items={TIMES_IN_FORCE.map((t) => ({ value: t, label: TIME_IN_FORCE_WORDS[t] }))}
            disabled={disabled}
          >
            <SelectTrigger id={`${id}-tif`} width="full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIMES_IN_FORCE.map((t) => (
                <SelectItem key={t} value={t}>
                  {TIME_IN_FORCE_WORDS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {usesStop(draft.type) || usesLimit(draft.type) ? (
        <div className="grid grid-cols-2 gap-3">
          {usesStop(draft.type) ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-stop`}>Stop price</Label>
              <Input
                id={`${id}-stop`}
                type="number"
                inputMode="decimal"
                value={draft.stop}
                onChange={(e) => onChange({ ...draft, stop: e.target.value })}
                disabled={disabled}
              />
            </div>
          ) : null}
          {usesLimit(draft.type) ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-limit`}>Limit price</Label>
              <Input
                id={`${id}-limit`}
                type="number"
                inputMode="decimal"
                value={draft.limit}
                onChange={(e) => onChange({ ...draft, limit: e.target.value })}
                disabled={disabled}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
