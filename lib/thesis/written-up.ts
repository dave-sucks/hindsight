/**
 * written-up.ts — which Activity line is a write-up, for the stock's page and every agent's row, and the price under a thesis's belief ("Written Sep 13 at
 * $38.38"): what the stock cost when the research writer wrote it up.
 *
 * The writer's own pull records it ("Data pulled", payload.currentPrice). A
 * mint's CREATED row stamps the plan's buy level instead (IOT 2026-09-13:
 * $39.55 against a $38.38 stock), so it is never the fallback; a refresh's
 * row stamps the pulled price, so it is.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import { APP_RUNS } from "@/lib/runs/app-run";

const wrote = (column: string, some: Prisma.JsonNullableFilter): Prisma.ThesisUpdateWhereInput => ({ fieldChanges: { path: [column, "to"], ...some } });

/**
 * A write-up: a line of a Writer's run, or the line of a connected app's day that wrote the research itself. An app's
 * day also holds its notes, its trigger edits and the watches it started with nothing written yet, and none of those is one.
 */
export const WRITE_UP_LINE: Prisma.ThesisUpdateWhereInput = {
  OR: [
    { run: { mode: "THESIS_WRITER" } },
    {
      run: APP_RUNS,
      OR: [
        { type: "CREATED", thesis: { coreBelief: { not: null } } },
        ...["coreBelief", "company", "bearCase"].map((column) => wrote(column, { string_contains: "" })),
        wrote("kpis", { array_contains: [] }),
      ],
    },
  ],
};

export function writtenUpPrice(
  row: { type: string; priceAtTime: number | null } | null,
  pullPayload: unknown,
): number | null {
  const pulled = (pullPayload as { currentPrice?: unknown } | null)?.currentPrice;
  if (typeof pulled === "number" && Number.isFinite(pulled) && pulled > 0) return pulled;
  if (!row || row.type === "CREATED") return null;
  return row.priceAtTime ?? null;
}
