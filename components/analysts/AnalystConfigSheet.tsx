"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  AnalystConfigForm,
  type FormValues,
  type FormChangeHandler,
} from "@/components/analysts/AnalystConfigForm";
import { updateAnalystField } from "@/lib/actions/analyst.actions";
import type { AnalystConfig } from "@/lib/actions/analyst.actions";

interface AnalystConfigSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: AnalystConfig;
  /** Live prices keyed by symbol, forwarded to the Monitors-tab watchlist. */
  livePrices?: Record<string, number>;
}

// Sheet wrapper — shown from the analyst detail header. Adapts the DB-shape
// AnalystConfig into the form's canonical FormValues, and pipes per-field
// onChange straight to updateAnalystField on the server.
export function AnalystConfigSheet({
  open,
  onOpenChange,
  config,
  livePrices,
}: AnalystConfigSheetProps) {
  const [, startTransition] = useTransition();

  const values: FormValues = {
    name: config.name,
    description: config.description,
    analystPrompt: config.analystPrompt,
    watchlist: config.watchlist,
    directionBias: (config.directionBias as FormValues["directionBias"]) ?? "BOTH",
    maxOpenPositions: config.maxOpenPositions,
    tradeSize: config.tradeSize,
    tradingEnvironment: config.tradingEnvironment,
    maxPositionTotal: config.maxPositionTotal,
    runDaysOfWeek: config.runDaysOfWeek,
    setupIds: config.setupIds,
    emailAlerts: config.emailAlerts,
    twinAnalystId: config.twinAnalystId,
    twinChoices: config.twinChoices,
    sectors: config.sectors,
    marketCapMin: config.marketCapMin,
    marketCapMax: config.marketCapMax,
    exclusionList: config.exclusionList,
  };

  const handleChange: FormChangeHandler = (field, value) => {
    // The form's FormValues field names align 1:1 with UpdatableField for
    // every persisted field. tradingEnvironment is read-only context here
    // (promotion/demotion runs through the Promote dialog, which force-closes
    // positions — not a plain field write).
    if (field === "tradingEnvironment") {
      return;
    }
    startTransition(async () => {
      try {
        await updateAnalystField(
          config.id,
          field as Parameters<typeof updateAnalystField>[1],
          value,
        );
      } catch {
        toast.error("Couldn't save that change.");
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[420px] sm:max-w-[420px] flex flex-col p-0"
      >
        <SheetHeader className="shrink-0 px-3 pt-3">
          <SheetTitle className="text-sm font-semibold">Configuration</SheetTitle>
          <SheetDescription className="text-xs">
            Edit settings directly or use the AI chat.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 min-h-0">
          <AnalystConfigForm
            values={values}
            onChange={handleChange}
            analystId={config.id}
            livePrices={livePrices}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
