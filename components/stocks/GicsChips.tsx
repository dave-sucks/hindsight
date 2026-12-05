"use client";

/**
 * A stock's place in GICS as gray chips under its description: Sector ·
 * Industry · Sub-industry, the name once where the sub-industry has the
 * industry's name. Clicking one opens the 163, grouped by sector and
 * industry; the owner's pick is saved as his (expert review 1.14-3).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { GICS_INDUSTRY_NODES, GICS_SECTOR_NODES, GICS_SUB_INDUSTRY_NODES } from "@/lib/universe/gics";
import type { StockGicsChip } from "@/lib/types/thesis-sheet";

/** The 74 industries with their sub-industries, each under its sector's name. */
const GROUPS = GICS_INDUSTRY_NODES.map((industry) => ({
  heading: `${GICS_SECTOR_NODES.find((s) => industry.code.startsWith(s.code))!.name} · ${industry.name}`,
  subs: GICS_SUB_INDUSTRY_NODES.filter((s) => s.code.startsWith(industry.code)),
}));

/** The names the chips show, the sub-industry left out where it repeats the industry. */
export function gicsChipNames(g: Pick<StockGicsChip, "sector" | "industry" | "subIndustry">): string[] {
  return g.subIndustry === g.industry ? [g.sector, g.industry] : [g.sector, g.industry, g.subIndustry];
}

export function GicsChips({
  ticker,
  gics,
  onSaved,
}: {
  ticker: string;
  gics: StockGicsChip | null;
  onSaved: (next: StockGicsChip) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const pick = async (code: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/stocks/${encodeURIComponent(ticker)}/gics`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const json = (await res.json().catch(() => null)) as { gics?: StockGicsChip; error?: string } | null;
      if (!res.ok || !json?.gics) throw new Error(json?.error ?? "Couldn't save the classification.");
      onSaved(json.gics);
      setOpen(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the classification.");
    } finally {
      setSaving(false);
    }
  };

  const names = gics ? gicsChipNames(gics) : ["Not classified"];
  const setBy = gics == null ? "Not set yet." : gics.setBy === "OWNER" ? "Set by you. Nothing an agent runs changes it." : "Set by the research agent. Your pick replaces it and stays.";

  return (
    <>
      {names.map((name, i) => (
        <Popover key={name} open={open === i} onOpenChange={(o) => setOpen(o ? i : null)}>
          <PopoverTrigger render={<Badge variant="fact" shape="square" render={<button type="button" />} />}>{name}</PopoverTrigger>
          <PopoverContent align="start" size="lg">
            <PopoverHeader>
              <PopoverTitle>Where {ticker} sits in GICS</PopoverTitle>
              <PopoverDescription>{setBy}</PopoverDescription>
            </PopoverHeader>
            <Command>
              <CommandInput placeholder="Search the 163 sub-industries…" />
              <CommandList>
                <CommandEmpty>No sub-industry matches.</CommandEmpty>
                {GROUPS.map((g) => (
                  <CommandGroup key={g.heading} heading={g.heading}>
                    {g.subs.map((s) => (
                      <CommandItem
                        key={s.code}
                        value={`${s.code} ${s.name} ${g.heading}`}
                        data-checked={gics?.code === s.code}
                        disabled={saving}
                        onSelect={() => pick(s.code)}
                      >
                        {s.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      ))}
    </>
  );
}
