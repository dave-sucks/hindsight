"use client";

/**
 * How a trade card waits for you (expert review 1.13): your numbers for every
 * card, a buy, add, trim or sale, whoever made it. One row each, its name and
 * what it does on the left, the number on the right. OWNER-only.
 */

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { InfoRow } from "@/components/ui/info-row";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { setTradeCardSetting, type TradeCardField, type TradeCardSettings } from "@/lib/actions/account-settings.actions";

const ROWS: Array<{ field: TradeCardField; label: string; description: string; unit: string; saved: (v: number) => string }> = [
  {
    field: "cardWaitDays",
    label: "How long a trade card waits for you (trading days)",
    description:
      "A card waits until the close of this many trading days after the day it was made, unless you answer it or its analyst takes it back first. When it runs out unanswered, nothing is traded and you get an email. Its trigger turning false doesn't end it. This is how long you have to answer, not how long an approved order works.",
    unit: "days",
    saved: (v) => `Trade cards now wait ${v} trading day${v === 1 ? "" : "s"}`,
  },
];

export function TradeCardSettingsForm({ initial, canEdit }: { initial: TradeCardSettings; canEdit: boolean }) {
  const [settings, setSettings] = useState<TradeCardSettings>(initial);
  const [text, setText] = useState<Record<TradeCardField, string>>(() => Object.fromEntries(ROWS.map((r) => [r.field, String(initial[r.field])])) as Record<TradeCardField, string>);
  const [pending, startTransition] = useTransition();

  function commit(field: TradeCardField) {
    const raw = text[field].trim();
    const value = Number(raw);
    if (raw === "" || value === settings[field]) return setText({ ...text, [field]: String(settings[field]) });
    startTransition(async () => {
      const r = await setTradeCardSetting({ field, value });
      if (!r.ok) {
        toast.error(r.error);
        setText((t) => ({ ...t, [field]: String(settings[field]) }));
        return;
      }
      setSettings(r.settings);
      setText((t) => ({ ...t, [field]: String(r.settings[field]) }));
      toast.success(ROWS.find((row) => row.field === field)!.saved(r.settings[field]));
    });
  }

  return (
    <>
      {ROWS.map((row) => (
        <InfoRow key={row.field} label={row.label} description={row.description} border={false}>
          <div className="w-24">
            <InputGroup>
              <InputGroupInput
                type="text"
                inputMode="numeric"
                size={3}
                value={text[row.field]}
                aria-label={row.label}
                disabled={!canEdit || pending}
                onChange={(e) => setText({ ...text, [row.field]: e.target.value })}
                onBlur={() => commit(row.field)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit(row.field);
                }}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{row.unit}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </div>
        </InfoRow>
      ))}
    </>
  );
}
