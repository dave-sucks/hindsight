"use client";

/**
 * The account's market triggers (lib/agent/triggers/market.ts): one row for
 * each of the three every account starts with, as Stop when buying's row
 * is laid out: what it watches on the left, its percent and its switch on
 * the right. The percent saves when you leave the box or press Enter; off
 * removes the trigger, on puts it back as it started
 * (MARKET_TRIGGER_DEFAULTS). Every save goes through the routes the
 * account's rules use (/api/levels/market/:accountId/triggers).
 */

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { triggerSlot, type When } from "@/lib/agent/triggers/condition";
import { MARKET_TRIGGER_DEFAULTS } from "@/lib/agent/triggers/market-defaults";
import type { Trigger } from "@/lib/agent/triggers/types";

/** What each of the three watches, in the row's words. */
const ROW_LABEL: Record<string, string> = {
  "market-fall": "The S&P is down this much on the day",
  "market-rise": "The S&P is up this much on the day",
  "market-turn": "The S&P closes back over its 20-day average after falling this much from its high",
};

const valueOf = (t: Trigger) => (t.predicate as { value?: number }).value ?? null;

/** The server's reason for a refused save, in its words. */
async function refusal(r: Response): Promise<string> {
  const text = await r.text();
  try {
    return (JSON.parse(text) as { error?: string }).error ?? text;
  } catch {
    return text || `HTTP ${r.status}`;
  }
}

export function MarketTriggersSetting({ accountId, initial, canEdit }: { accountId: string; initial: Trigger[]; canEdit: boolean }) {
  const [triggers, setTriggers] = useState<Trigger[]>(initial);
  // Each answer redraws the rows from what is stored, so a refused number goes back to the stored one.
  const [answered, setAnswered] = useState(0);
  const [pending, startTransition] = useTransition();
  const base = `/api/levels/market/${accountId}/triggers`;

  /** Runs one save; on success the row shows what the server stored. */
  function send(run: () => Promise<Response>, next: (body: { trigger?: Trigger }) => Trigger[]) {
    startTransition(async () => {
      const r = await run();
      if (r.ok) setTriggers(next((await r.json()) as { trigger?: Trigger }));
      else toast.error(await refusal(r));
      setAnswered((n) => n + 1);
    });
  }

  return (
    <div className="space-y-3">
      {MARKET_TRIGGER_DEFAULTS.map((d) => {
        const stored = triggers.find((t) => triggerSlot(t) === triggerSlot(d)) ?? null;
        return (
          <MarketRow
            key={`${d.id}:${answered}`}
            id={`market-trigger-${d.id}`}
            label={ROW_LABEL[d.id]}
            value={valueOf(stored ?? d)}
            on={stored != null}
            locked={!canEdit || pending}
            onValue={(value) => {
              if (!stored) return;
              const predicate = { ...(stored.predicate as object), value } as When;
              send(
                () => fetch(`${base}/${stored.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ replace: { action: stored.action, predicate } }) }),
                (b) => triggers.map((t) => (t.id === stored.id && b.trigger ? b.trigger : t)),
              );
            }}
            onSwitch={(on) => {
              if (on) {
                send(
                  () => fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: d.action, predicate: d.predicate, rationale: d.rationale }) }),
                  (b) => (b.trigger ? [...triggers, b.trigger] : triggers),
                );
              } else if (stored) {
                send(() => fetch(`${base}/${stored.id}`, { method: "DELETE" }), () => triggers.filter((t) => t.id !== stored.id));
              }
            }}
          />
        );
      })}
    </div>
  );
}

function MarketRow({ id, label, value, on, locked, onValue, onSwitch }: { id: string; label: string; value: number | null; on: boolean; locked: boolean; onValue: (v: number) => void; onSwitch: (on: boolean) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value));

  function commit() {
    const n = Number(text.trim());
    if (text.trim() === "" || !Number.isFinite(n) || n === value) return setText(value == null ? "" : String(value));
    onValue(n);
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex shrink-0 items-center gap-2">
        <div className="w-20">
          <InputGroup>
            <InputGroupInput
              type="text"
              inputMode="decimal"
              size={4}
              value={text}
              aria-label={`${label}, percent`}
              disabled={!on || locked}
              onChange={(e) => setText(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit();
              }}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>%</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </div>
        <Switch id={id} checked={on} disabled={locked} onCheckedChange={onSwitch} />
      </div>
    </div>
  );
}
