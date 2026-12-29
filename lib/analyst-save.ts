/**
 * An analyst saved from a proposal, the one way: Create and Apply in Hindsight (lib/actions/analyst.actions.ts, which
 * checks who is signed in) and the same two clicks in ChatGPT or Claude (lib/mcp/analysts.ts, which checks the connection).
 */
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { writeThesisUpdate } from "@/lib/agent/thesis-updates";
import { reviewCadenceTrigger } from "@/lib/agent/triggers/defaults";
import { getHeldOrWatchedSymbols, getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { NEW_ANALYST_DEFAULTS, normalizeAnalystPatch, watchlistAdds, watchlistReasons } from "@/lib/analyst-settings";

/** Whose click it is, already checked. */
export interface SavedBy {
  userId: string;
  accountId: string;
}

export interface BuilderConfig {
  name: string;
  analystPrompt: string;
  description?: string;
  directionBias: "LONG" | "SHORT" | "BOTH";
  /** The setups this analyst runs (DAV-280); the first is its signature setup. */
  setupIds?: string[];
  sectors: string[];
  /** What a full buy spends. */
  tradeSize: number;
  /** Most in one stock, adds included; omit for the new analyst's default. */
  maxPositionTotal?: number;
  maxOpenPositions: number;
  watchlist?: string[];
  exclusionList?: string[];
  // The rest of the fence; sectors is above.
  marketCapMin?: number | null;
  marketCapMax?: number | null;
}

/** A new analyst before the proposal: what Create checks the proposal against. */
const NEW_ANALYST_ROW = {
  ...NEW_ANALYST_DEFAULTS,
  name: "Untitled Analyst",
  analystPrompt: "General market research analyst",
  description: "",
  setupIds: [] as string[],
  sectors: [] as string[],
  marketCapMin: null as bigint | null,
  marketCapMax: null as bigint | null,
  exclusionList: [] as string[],
};

/** Create: the proposal on a new analyst's defaults, and one watch per name on its watchlist. */
export async function createAnalyst({ userId, accountId }: SavedBy, data: BuilderConfig): Promise<{ id: string }> {
  // One normalizer for Create, Apply and Settings (lib/analyst-settings.ts):
  // the proposal on top of a new analyst's defaults.
  const fields = { ...NEW_ANALYST_ROW, ...normalizeAnalystPatch(NEW_ANALYST_ROW, data as unknown as Record<string, unknown>) };

  console.log(`[analyst] Creating analyst: name="${fields.name}" sectors=${fields.sectors.join(",") || "all"} bias=${fields.directionBias} posSize=${fields.tradeSize}`);

  // The watchlist seeds: each name cleaned and once (watchlistAdds), with its reason.
  const reasons = watchlistReasons(data.watchlist);
  const seedItems = watchlistAdds(data.watchlist, []).map((symbol) => ({
    symbol,
    reason: reasons.get(symbol),
  }));

  // ── Transactional creation: analyst + watchlist ──
  const analyst = await prisma.$transaction(async (tx) => {
    // 1. Create the analyst config (core record)
    const newAnalyst = await tx.agentConfig.create({
      data: {
        userId,
        accountId,
        ...fields,
        enabled: true,
        // Watchlist removed from AgentConfig — Thesis(status=WATCHING) is
        // the single store now. Seed theses are minted below.
        graduationWinRate: 0.65,
        graduationMinTrades: 50,
      },
    });

    // 2. Watchlist-collapse: builder seeds as Thesis(direction=null/WATCHING,
    //    source_kind='BUILDER_SEED') under a fresh BUILDER_SEED ResearchRun.
    //    Thesis is the single store; AnalystWatchlistItem is gone.
    if (seedItems.length > 0) {
      const builderRun = await tx.researchRun.create({
        data: {
          userId,
          accountId,
          agentConfigId: newAnalyst.id,
          source: "BUILDER",
          status: "COMPLETE",
          mode: "BUILDER_SEED",
          environment: "PAPER",
          parameters: {
            note: "Analyst-creation watchlist seed; one null-direction WATCHING thesis per ticker.",
            seedCount: seedItems.length,
          },
          completedAt: new Date(),
        },
        select: { id: true },
      });

      const createdTheses = await Promise.all(
        seedItems.map((w) =>
          tx.thesis.create({
            data: {
              researchRunId: builderRun.id,
              userId,
              accountId,
              ticker: w.symbol,
              source: "BUILDER",
              // P1-24 B4: unresearched watchlist seed → direction=null, status
              // stays WATCHING. Agent promotes null → LONG/SHORT on first review.
              direction: null,
              status: "WATCHING",
              modelUsed: "builder",
              // Seed clock — see the W1 note in watchlist.actions.ts:
              // WATCHING doesn't inherit cadence, so a triggerless seed
              // is invisible forever. 7d = the old account-floor pace.
              triggers: [
                { ...reviewCadenceTrigger(7), source: "DEFAULT" },
              ] as object[],
              sourceKind: "BUILDER_SEED",
              sourceRationale: w.reason || "Builder-seeded during analyst creation",
            },
            select: { id: true, ticker: true },
          }),
        ),
      );

      for (const t of createdTheses) {
        await writeThesisUpdate(
          {
            thesisId: t.id,
            type: "CREATED",
            summary: `Builder-seeded ${t.ticker} on analyst creation (awaiting first research)`,
            fieldChanges: { status: { from: null, to: "WATCHING" } },
            runId: builderRun.id,
            positionAtTime: null,
          },
          tx,
        );
      }

      console.log(
        `[analyst] Created ${createdTheses.length} null-direction watchlist theses for analyst ${newAnalyst.id}`,
      );
    }


    return newAnalyst;
  });
  // A new analyst's Triggers tab starts empty: its stocks run on the account's rules and their own triggers.

  console.log(`[analyst] Created analyst id=${analyst.id} name="${fields.name}"`);
  revalidatePath("/analysts");
  return { id: analyst.id };
}

/** The stored values a Settings or editor change is checked against. */
export const STORED_FOR_PATCH = { name: true, analystPrompt: true, tradeSize: true, maxPositionTotal: true } as const;

/** Apply: a change to an analyst. A field left undefined keeps its value, and the watchlist only adds. */
export async function changeAnalyst({ userId, accountId }: SavedBy, id: string, data: Partial<BuilderConfig>): Promise<void> {
  const stored = await prisma.agentConfig.findFirst({
    where: { id, accountId },
    select: { id: true, ...STORED_FOR_PATCH },
  });
  if (!stored) throw new Error("Analyst not found");

  // One normalizer for Create, Apply and Settings (lib/analyst-settings.ts).
  const updateData: Record<string, unknown> = normalizeAnalystPatch(stored, data as unknown as Record<string, unknown>);

  // Adds → null-direction WATCHING under a fresh EDITOR_SEED ResearchRun, the
  // names the change list showed (watchlistAdds). A name left out is kept: a
  // watch is dropped from its own page or by a run.
  if (data.watchlist !== undefined) {
    const reasons = watchlistReasons(data.watchlist);
    const toCreate = watchlistAdds(data.watchlist, await getHeldOrWatchedSymbols(id)).map((symbol) => ({
      symbol,
      reason: reasons.get(symbol),
    }));

    // Create newly-added names.
    if (toCreate.length > 0) {
      try {
        const editorRun = await prisma.researchRun.create({
          data: {
            userId,
            accountId,
            agentConfigId: id,
            source: "EDITOR",
            status: "COMPLETE",
            mode: "EDITOR_SEED",
            environment: "PAPER",
            parameters: {
              note: "Editor analyst-update watchlist additions; one null-direction WATCHING thesis per ticker.",
              addCount: toCreate.length,
            },
            completedAt: new Date(),
          },
          select: { id: true },
        });

        for (const w of toCreate) {
          const thesis = await prisma.thesis.create({
            data: {
              researchRunId: editorRun.id,
              userId,
              accountId,
              ticker: w.symbol,
              source: "EDITOR",
              // P1-24 B4: unresearched watchlist seed → direction=null, status
              // stays WATCHING. Agent promotes null → LONG/SHORT on first review.
              direction: null,
              status: "WATCHING",
              modelUsed: "editor",
              // Seed clock — same W1 rule as the builder seed above.
              triggers: [
                { ...reviewCadenceTrigger(7), source: "DEFAULT" },
              ] as object[],
              sourceKind: "EDITOR_SEED",
              sourceRationale: w.reason || "Editor-seeded via analyst-edit chat",
            },
            select: { id: true },
          });

          await writeThesisUpdate(
            {
              thesisId: thesis.id,
              type: "CREATED",
              // A title, never a paragraph: the reason is the seed's sourceRationale.
              summary: `Editor added ${w.symbol} to watchlist (awaiting first research)`,
              fieldChanges: { status: { from: null, to: "WATCHING" } },
              runId: editorRun.id,
              positionAtTime: null,
            },
            prisma,
          );
        }
      } catch (err) {
        console.error(
          `[analyst:editor-update] watchlist-seed create FAILED for analyst ${id}:`,
          err,
        );
      }
    }
  }

  await prisma.agentConfig.update({
    where: { id },
    data: updateData,
  });


  revalidatePath(`/analysts/${id}`);
  revalidatePath("/analysts");
}

/** An analyst as a change to it is proposed against: its settings now, and what it holds or watches. Null when the account has no such analyst. */
export async function analystToChange(accountId: string, id: string): Promise<{ currentConfig: Record<string, unknown>; heldOrWatched: string[] } | null> {
  const config = await prisma.agentConfig.findFirst({ where: { id, accountId } });
  if (!config) return null;
  const [watchlist, heldOrWatched] = await Promise.all([getWatchlistSymbols(id), getHeldOrWatchedSymbols(id)]);
  return {
    heldOrWatched,
    // AgentConfigData's shape.
    currentConfig: {
      name: config.name,
      description: config.description,
      analystPrompt: config.analystPrompt,
      directionBias: config.directionBias,
      setupIds: config.setupIds,
      sectors: config.sectors,
      marketCapMin: config.marketCapMin != null ? Number(config.marketCapMin) : null,
      marketCapMax: config.marketCapMax != null ? Number(config.marketCapMax) : null,
      tradeSize: config.tradeSize ? Number(config.tradeSize) : undefined,
      maxPositionTotal: config.maxPositionTotal,
      maxOpenPositions: config.maxOpenPositions,
      watchlist,
      exclusionList: config.exclusionList,
    },
  };
}
