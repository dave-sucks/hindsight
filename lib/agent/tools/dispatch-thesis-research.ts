/**
 * dispatch_thesis_research — orchestrator-side tool. Spawns a thesis-writer
 * sub-agent run for one ticker. Returns immediately with the child run ID;
 * the actual deep-research work happens asynchronously in the
 * `thesis-writer` Inngest function.
 *
 * Pattern: insert a child ResearchRun (mode="THESIS_WRITER",
 * parentRunId=ctx.runId), fire `app/thesis.write.requested`, return the
 * childRunId. Discovery / Daily / Tactical / Principal Chat all call this
 * — per-orchestrator wait semantics live in the caller (fire-and-forget vs
 * waitForEvent vs inline call).
 *
 * See docs/plans/THESIS_RESEARCH_V2.md §6.
 */

import { z } from "zod";
import { describeFilingEvent } from "@/lib/market-data/sec-events";
import { defineTool } from "@/lib/agent/define-tool";
import { chatFindings } from "@/lib/agent/thesis-research/chat-findings";
import type { ToolContext } from "@/lib/agent/tool-context";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { inngest } from "@/lib/inngest/client";
import { onTheOtherAccount } from "@/lib/agent/analyst-scope";
import { findInFlightWriter } from "@/lib/agent/thesis-writer-dispatch";
import { isAccountRun, newStockRefusal } from "@/lib/agent/portfolio-manager/limits";
import { checkUniverse } from "@/lib/agent/universe";
import { getStockGics } from "@/lib/universe/stock-gics";
import { itemsText } from "@/lib/agent/reply-lines";


/** The longest screen row the writer's prompt carries. */
/** The brief: what the old reason, research notes (2,000) and pasted idea (3,000) carried, together. */
export const BRIEF_MAX = 5_000;

/** A long text is cut at the last whole word that fits, with "…". */
export function trimTo(text: string, max: number): string {
  const s = text.trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

const namesAnalyst = (ctx: ToolContext) => ctx.runMode === "PRINCIPAL_CHAT" && !ctx.analystId;

/**
 * Does a run's `analyst_id` name this analyst? Its id, or its name in any case with any punctuation between the words:
 * the Secular Compounder's 2026-10-15 morning run wrote "secular-compounder" for its own name (ETN 10-15).
 */
export function namesThisAnalyst(a: { id: string; name: string }, asked: string): boolean {
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return a.id.toLowerCase() === asked.trim().toLowerCase() || words(a.name) === words(asked);
}

/** The analyst's settings a stock new to it meets (lib/agent/universe.ts). */
interface AnalystSettings {
  name: string;
  enabled: boolean;
  sectors: string[];
  marketCapMin: bigint | number | null;
  marketCapMax: bigint | number | null;
  exclusionList: string[];
}

/**
 * The receiving analyst's own settings, the hard stops on a stock new to it (one it doesn't hold or watch): it is on,
 * and the stock is in its universe (checkUniverse: its sectors, its market-cap band, its exclusion list). A stock it
 * holds or watches passes the universe, as everywhere. Null when it may go; else the refusal, with what to do instead.
 */
export async function newStockStop(analyst: AnalystSettings, ticker: string): Promise<string | null> {
  if (!analyst.enabled) return `${analyst.name} is paused by the owner, so it starts no new stock. Send $${ticker} to an analyst that is on, or leave it.`;
  const fence = {
    sectors: analyst.sectors ?? [],
    marketCapMin: analyst.marketCapMin != null ? Number(analyst.marketCapMin) : null,
    marketCapMax: analyst.marketCapMax != null ? Number(analyst.marketCapMax) : null,
    exclusionList: analyst.exclusionList ?? [],
  };
  if (!fence.sectors.length && fence.marketCapMin == null && fence.marketCapMax == null && !fence.exclusionList.length) return null;
  // The saved GICS sector and market cap: a stock with neither on file, or a read that fails, passes that
  // part, as checkUniverse reads a missing fact.
  const orNull = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch {
      return null;
    }
  };
  const [gics, listing] = await Promise.all([
    orNull(() => getStockGics([ticker])),
    orNull(() => prisma.stockListing.findUnique({ where: { symbol: ticker }, select: { marketCap: true } })),
  ]);
  const check = checkUniverse({ ticker, sector: gics?.get(ticker)?.place.sector.name ?? null, marketCap: listing?.marketCap ?? null }, fence);
  if (check.inUniverse) return null;
  return `$${ticker} is outside the universe the owner set for ${analyst.name} (${check.failedReasons.join("; ")}). Send it to an analyst whose universe has it, or leave it.`;
}

/** The new stocks this run has sent: its Writers that had no thesis to refresh. */
async function newStocksSent(runId: string): Promise<string[]> {
  const sent = await prisma.researchRun.findMany({ where: { parentRunId: runId, mode: "THESIS_WRITER" }, select: { parameters: true } });
  return sent.map((r) => r.parameters as { mode?: string; ticker?: string } | null).flatMap((p) => (p?.mode === "mint" && p.ticker ? [p.ticker] : []));
}

export const dispatchThesisResearch = defineTool({
  description:
    "Send a stock to the Writer, which researches it and writes its thesis, or refreshes the one it has. " +
    "It returns at once with the Writer's run id; the write-up takes a few minutes, and wait_for_thesis_refresh waits for it.",
  schema: z.object({
    ticker: z.string().describe("The stock, e.g. NVDA."),
    analyst_id: z.string().describe("The analyst the stock is for, by its name (get_analysts)."),
    brief: z
      .string()
      .min(20)
      .transform((s) => trimTo(s, BRIEF_MAX))
      .describe("What the Writer reads first: why this stock, what you found (the numbers, the links), whose idea it is, and your own view. To ask for a new playbook on a stock we hold, name it, say why, and say which of its triggers should change; the Writer decides."),
    source_link: z.string().optional().describe("The link to the post or article the idea came from, when there is one."),
  }),
  // Every run that sees a stock may name the analyst, by its name; the chat with no analyst pinned always does. Left
  // out, a run with an analyst sends for its own (ETN 10-15). A run that sees a stock whose trade is another analyst's
  // sends it there by name (hub row 1.16-8). The Portfolio Manager names one when two analysts hold or watch the stock
  // (CRWD 11-19), or none does: a new watch. A discovery run finds stocks for its one analyst and files each pick under
  // it (lib/agent/discovery/run.ts), so it sends for that analyst. A trigger run sends its own stock (fromRun).
  schemaFor: (ctx, schema) => {
    const mine = namesAnalyst(ctx)
      ? schema
      : isAccountRun(ctx)
        ? schema.extend({ analyst_id: z.string().optional().describe("The analyst, by its name in the stock table. Only for a stock no analyst holds or watches (the analyst it is for), or one more than one does (whose thesis to refresh).") })
        : ctx.runMode === "DISCOVERY"
          ? schema.omit({ analyst_id: true })
          : schema.extend({ analyst_id: z.string().optional().describe("Leave it out to send the stock for this analyst. To hand it to another analyst whose trade it is, that analyst's name, as the other analysts in the book are listed.") });
    return ctx.runMode === "INTRADAY_TACTICAL" ? mine.omit({ ticker: true }) : mine;
  },
  fromRun: (ctx) => (ctx.runStock ? { ticker: ctx.runStock.ticker } : null),
  ui: "thesis-card" as const,
  // The model reads the sentence (the Writer's run id in it), a refusal's note and any red flag in the filings (lib/agent/reply-lines.ts).
  forModel: (r) => itemsText(r.ok && typeof (r.data as { redFlag?: unknown })?.redFlag === "string" ? { ...r, summary: `${r.summary}\n${(r.data as { redFlag: string }).redFlag}` } : r),
  groupId: "thesis-dispatch",

  progressLabel: ({ ticker }) => `Sending $${ticker.toUpperCase()} to the Writer`,

  execute: async (args, ctx, call) => {
    const T = args.ticker.toUpperCase();
    // What the chat found on the stock that code can't pull again, carried by code (chat-findings.ts).
    const chatFound = ctx.runMode === "PRINCIPAL_CHAT" ? chatFindings(T, call?.messages) : null;

    // Verify the analyst exists + belongs to this account before inserting
    // the child run row. The FK on ResearchRun.agentConfigId is SetNull, so
    // a bogus id wouldn't fail at insert — it'd just orphan the run.
    // The Portfolio Manager has no analyst: the stock goes to the analyst whose live thesis it is, in this account and book.
    // With two (CRWD 11-19: watched by the PEAD Specialist and the Secular Compounder), it names one or is refused.
    let analystId: string | undefined = ctx.analystId;
    // The Portfolio Manager's brief on a stock nobody covers: the new watch's first Activity line.
    let newWatchBrief: string | null = null;
    if (isAccountRun(ctx)) {
      const live = await prisma.thesis.findMany({
        where: { ticker: T, accountId: ctx.accountId, status: { in: ["HOLDING", "WATCHING", "PROMOTED"] }, ...inBook(ctx.runEnvironment) },
        orderBy: { createdAt: "desc" },
        select: { researchRun: { select: { agentConfigId: true } } },
      });
      const ids = [...new Set(live.map((t) => t.researchRun?.agentConfigId).filter((id): id is string => !!id))];
      const found = ids.length ? await prisma.agentConfig.findMany({ where: { id: { in: ids }, accountId: ctx.accountId }, select: { id: true, name: true } }) : [];
      // Newest thesis first.
      const owners = ids.flatMap((id) => found.filter((o) => o.id === id));
      // No analyst holds or watches it: a new watch, for the analyst it names among this book's that are on.
      const startsWatch = owners.length === 0;
      const choices = startsWatch
        ? await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId, enabled: true, tradingEnvironment: ctx.runEnvironment }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } })
        : owners;
      const asked = args.analyst_id?.trim().toLowerCase();
      const named = asked ? choices.find((o) => o.id.toLowerCase() === asked || o.name.toLowerCase() === asked) : owners.length === 1 ? owners[0] : undefined;
      const full = startsWatch ? newStockRefusal(ctx.runId ? await newStocksSent(ctx.runId) : [], T) : null;
      if (!named || full) {
        const list = owners.map((o) => `${o.name} (${o.id})`).join(", ");
        const note =
          full ??
          (startsWatch
            ? `No analyst holds or watches $${T}. To start a watch on it, send it again with the analyst it is for in analyst_id: ${choices.map((o) => o.name).join(", ")}.`
            : args.analyst_id
              ? `${args.analyst_id} doesn't hold or watch $${T}. The analysts who do: ${list}. Send it again with one of their ids in analyst_id.`
              : `$${T} is held or watched by ${owners.length} analysts: ${list}. Send it again with the one whose thesis to refresh in analyst_id.`);
        return { summary: `Dispatch refused for $${T}: ${note}`, data: { childRunId: null, status: "FAILED" as const, note }, sources: [] };
      }
      newWatchBrief = startsWatch ? args.brief : null;
      analystId = named.id;
    }
    // Any other run that names an analyst: one of this book's, by its name (or its id). An unknown name is refused with
    // the analysts that are on, never guessed (ETN 10-15's made-up slug).
    const asked = !isAccountRun(ctx) ? args.analyst_id?.trim() : undefined;
    if (asked) {
      // The run's book: its own analyst, and the analysts trading the same book (paper or live).
      const sameBook = ctx.runEnvironment && !namesAnalyst(ctx) ? [{ tradingEnvironment: ctx.runEnvironment }, ...(ctx.analystId ? [{ id: ctx.analystId }] : [])] : null;
      const book = await prisma.agentConfig.findMany({
        where: { accountId: ctx.accountId, ...(sameBook ? { OR: sameBook } : {}) },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, enabled: true },
      });
      const named = book.filter((a) => namesThisAnalyst(a, asked));
      if (named.length !== 1) {
        const on = book.filter((a) => a.enabled).map((a) => a.name).join(", ") || "none";
        const note = named.length
          ? `"${asked}" names ${named.length} analysts: ${named.map((a) => `${a.name} (${a.id})`).join(", ")}. Send it again with the id of the one it is for in analyst_id.`
          : `No analyst named "${asked}" trades this book. The analysts that are on: ${on}.${ctx.analystId ? " Leave analyst_id out to send it for this analyst." : ""}`;
        return { summary: `Dispatch refused for $${T}: ${note}`, data: { childRunId: null, status: "FAILED" as const, note }, sources: [] };
      }
      analystId = named[0].id;
    }
    const analyst = await prisma.agentConfig.findFirst({
      where: { id: analystId ?? "", accountId: ctx.accountId },
      select: {
        id: true,
        name: true,
        userId: true,
        accountId: true,
        tradingEnvironment: true,
        enabled: true,
        sectors: true,
        marketCapMin: true,
        marketCapMax: true,
        exclusionList: true,
      },
    });
    if (!analyst) {
      const note = `No analyst is named for $${T}. Send it again with the analyst it is for in analyst_id, by its name (get_analysts).`;
      return { summary: `Dispatch refused for $${T}: ${note}`, data: { childRunId: null, status: "FAILED" as const, note }, sources: [] };
    }

    const elsewhere = await onTheOtherAccount(ctx, analyst.id);
    if (elsewhere) return { summary: elsewhere, data: { childRunId: null, status: "FAILED" as const, note: elsewhere }, sources: [] };

    // Promotion context for refreshes on PROMOTED theses, read off the row.
    // The model is never shown a field for it: no stock has ever been
    // promoted, and the row is the only source of these numbers. We read the
    // four context fields and thread them into the worker so its research
    // prompt gets the RE-ENTER / DOWNGRADE / INVALIDATE framing.
    let effectivePromotionContext:
      | { paperTenureDays: number | null; paperRealizedPnl: number | null; paperReviewCount: number | null; promotedAt: string | null }
      | undefined;
    // Code finds the thesis by the stock: the analyst's live thesis is
    // refreshed. With none, it is new research, linked to its last passed or
    // retired thesis on the stock (a terminal thesis takes no refresh:
    // update_thesis refuses it, and HTFL 11-13 spent 248K tokens on one
    // passed in August).
    const live = await prisma.thesis.findFirst({
      where: { ticker: T, status: { in: ["HOLDING", "WATCHING", "PROMOTED"] }, researchRun: { agentConfigId: analyst.id } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    const last = live
      ? null
      : await prisma.thesis.findFirst({
          where: { ticker: T, status: { in: ["PASSED", "RETIRED"] }, researchRun: { agentConfigId: analyst.id } },
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, createdAt: true },
        });
    // A stock an agent sends to an analyst new to it meets that analyst's settings: it is on, and the stock is in its
    // universe. The owner's own request in chat is his to make: `/research $X` always goes (chat.md, "Research").
    const stop = live || ctx.runMode === "PRINCIPAL_CHAT" ? null : await newStockStop(analyst, T);
    if (stop) return { summary: `Dispatch refused for $${T}: ${stop}`, data: { childRunId: null, status: "FAILED" as const, note: stop }, sources: [] };
    const mode: "mint" | "refresh" = live ? "refresh" : "mint";
    const spent = ctx.fromApp && mode === "mint" ? newStockRefusal(await newStocksSent(ctx.runId), T, true) : null;
    if (spent) return { summary: `Dispatch refused for $${T}: ${spent}`, data: { childRunId: null, status: "FAILED" as const, note: spent }, sources: [] };
    const existingThesisId = live?.id;
    const parentThesisId = last?.id ?? null;
    const sentAs = last
      ? `Its thesis from ${last.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })} is ${last.status === "PASSED" ? "passed" : "retired"}, so this is new research on the stock, linked to it.`
      : null;
    if (mode === "refresh" && existingThesisId) {
      const existing = await prisma.thesis.findUnique({
        where: { id: existingThesisId },
        select: {
          status: true,
          paperTenureDays: true,
          paperRealizedPnl: true,
          paperReviewCount: true,
          promotedAt: true,
        },
      });
      if (existing && existing.status === "PROMOTED") {
        effectivePromotionContext = {
          paperTenureDays: existing.paperTenureDays,
          paperRealizedPnl: existing.paperRealizedPnl,
          paperReviewCount: existing.paperReviewCount,
          promotedAt: existing.promotedAt
            ? existing.promotedAt.toISOString()
            : null,
        };
      }
    }

    // Resolve parentRunId. ctx.runId might be a real ResearchRun id (the
    // scoped principal-chat path creates one and threads it through) or a
    // mode-name sentinel like "principal" (the unscoped path, where the
    // route falls back to `runId || agentMode`). Inserting a sentinel as
    // parentRunId would FK-violate `ResearchRun(parentRunId → ResearchRun.id)`,
    // so verify the row exists and pass `undefined` when it doesn't —
    // Prisma then omits the field and the child run lands as a top-level
    // orphan (which is the right behavior for unscoped dispatches anyway).
    let resolvedParentRunId: string | undefined;
    if (ctx.runId) {
      const parentRow = await prisma.researchRun.findUnique({
        where: { id: ctx.runId },
        select: { id: true },
      });
      if (parentRow) resolvedParentRunId = parentRow.id;
    }

    // ────────────────────────────────────────────────────────────────────
    // Cross-analyst in-flight dispatch dedup (DISCOVERY_OVERHAUL SOON-1c,
    // 2026-05-31). When two analysts in the same account both run discovery
    // simultaneously and both land on the same ticker, they previously
    // spawned two parallel thesis-writer runs — each burning ~$1-3 of
    // Claude tokens on duplicate deep research. Observed today on AVGO
    // (Catalyst Event PM + Momentum Breakout) and CRDO (Momentum Breakout
    // + Secular Compounder).
    //
    // Cardinality allows different analysts to have their own theses on
    // the same ticker (THESIS_ARCHITECTURE.md §3 — the rule is one
    // ACTIVE-or-WATCHING per analyst+ticker+direction, not per account).
    // What this gate prevents is PARALLEL writers running at the same
    // time — once the first writer completes, a second dispatch for a
    // different analyst is fine and will land cleanly.
    //
    // Behavior: if a THESIS_WRITER ResearchRun is currently RUNNING in
    // this account for this ticker, reject with a structured note telling
    // the agent (a) who owns it, (b) what to do instead (PASS-record for
    // this analyst). 30-minute age cap so a stuck writer doesn't block
    // forever; writers normally complete in 3-5 minutes.
    // ────────────────────────────────────────────────────────────────────
    // This analyst's Writer that finished in the last half hour blocks too: the
    // morning job's write-ups and the run's own sends met at 08:02 on 2026-11-19
    // (BEEM, CPA, DOYU written twice). Its result is the answer.
    // The block is for runs racing each other; the owner's chat asking for a refresh goes through, saying when the last was written.
    const inFlightWriter = await findInFlightWriter(analyst.accountId, T, analyst.id);
    let writtenLately: string | null = null;
    if (inFlightWriter?.status === "COMPLETE" && ctx.runMode === "PRINCIPAL_CHAT") {
      const ageMin = Math.round((Date.now() - inFlightWriter.startedAt.getTime()) / 60000);
      writtenLately = `$${T} was last written up for this analyst ${ageMin}m ago (run ${inFlightWriter.id}).`;
    } else if (inFlightWriter?.status === "COMPLETE") {
      const ageMin = Math.round((Date.now() - inFlightWriter.startedAt.getTime()) / 60000);
      console.warn(`[dispatch-thesis-research] ${T} written for analyst=${analyst.name} ${ageMin}m ago (run=${inFlightWriter.id}) — not sending it again.`);
      return {
        summary: `Dispatch refused for $${T}: ${analyst.name}'s Writer wrote it ${ageMin}m ago (run ${inFlightWriter.id}).`,
        data: {
          childRunId: null,
          status: "FAILED" as const,
          writtenBy: inFlightWriter.id,
          note:
            `$${T} was just written up for this analyst (run ${inFlightWriter.id}, started ${ageMin}m ago), and what it wrote is on the stock. ` +
            `Read it with get_stocks(tickers: ["${T}"]) and answer from it: a second Writer this soon repeats the same research.`,
        },
        sources: [],
      };
    }
    if (inFlightWriter && inFlightWriter.status !== "COMPLETE") {
      const ownerAnalyst = inFlightWriter.agentConfigId
        ? await prisma.agentConfig.findUnique({
            where: { id: inFlightWriter.agentConfigId },
            select: { name: true },
          })
        : null;
      const ownerLabel = ownerAnalyst?.name ?? "another analyst";
      const sameAnalyst = inFlightWriter.agentConfigId === analyst.id;
      const ageMin = Math.round(
        (Date.now() - inFlightWriter.startedAt.getTime()) / 60000,
      );
      console.warn(
        `[dispatch-thesis-research] In-flight writer for $${T} ` +
          `(run=${inFlightWriter.id}, owner=${ownerLabel}, age=${ageMin}m) — ` +
          `rejecting parallel dispatch from analyst=${analyst.name}.`,
      );
      return {
        summary:
          `Dispatch refused for $${T}: a thesis-writer is already in flight ` +
          `(run ${inFlightWriter.id}, owned by ${ownerLabel}, dispatched ${ageMin}m ago).`,
        data: {
          childRunId: null,
          status: "FAILED" as const,
          note: sameAnalyst
            ? `This analyst already has a thesis-writer running on $${T} ` +
              `(run ${inFlightWriter.id}, dispatched ${ageMin}m ago). Wait ` +
              `for it to complete — don't fan out a second writer for the ` +
              `same analyst on the same ticker.`
            : `Another analyst in this account (${ownerLabel}) is already ` +
              `running a thesis-writer on $${T} (run ${inFlightWriter.id}, ` +
              `dispatched ${ageMin}m ago). To avoid burning duplicate Claude ` +
              `tokens on parallel deep-research, wait for that writer to ` +
              `complete, then send the stock again for this analyst. ` +
              `(Cardinality allows different analysts to own their own theses ` +
              `on the same ticker — this gate only prevents PARALLEL writers, ` +
              `not separate theses across analysts.)`,
        },
        sources: [],
      };
    }

    // mode is intentionally a String column on ResearchRun (not a Prisma
    // enum) so new values like "THESIS_WRITER" don't need a migration. See
    // docs/plans/THESIS_RESEARCH_V2.md §7.
    // The brief is the writer's "Why you were dispatched" block.
    // The red-flag check before a writer is sent (DAV-269, SEC plan §6): a
    // serious filing in the last 90 days — restatement, bankruptcy,
    // delisting notice, auditor change, late report — is shown, in the
    // reason and on the row. A line, never a refusal. Fail-open: a failed
    // EDGAR read says so.
    const redFlag = await (async () => {
      try {
        const { fetchBookFilings } = await import("@/lib/market-data/sec-filings");
        const read = await fetchBookFilings({ tickers: [T], now: new Date(), lookbackDays: 90 });
        if (read.error) return `Red-flag check: EDGAR couldn't be read (${read.error}).`;
        return redFlagLine(read.byTicker.get(T) ?? []);
      } catch (err) {
        return `Red-flag check: EDGAR couldn't be read (${err instanceof Error ? err.message : String(err)}).`;
      }
    })();
    const reason = [args.brief, sentAs, redFlag]
      .filter(Boolean)
      .join("\n");

    const childRun = await prisma.researchRun.create({
      data: {
        userId: analyst.userId,
        accountId: analyst.accountId,
        agentConfigId: analyst.id,
        source: "AGENT",
        // Waiting: the Writer job runs five at a time, and its clock starts when it starts (startWaitingRun).
        status: "PENDING",
        mode: "THESIS_WRITER",
        // Environment authority order: the orchestrator run's env (when
        // threaded) → the ANALYST's tradingEnvironment → PAPER. The blind
        // `?? "PAPER"` default was wrong: principal-chat dispatches come
        // through with ctx.runEnvironment unset, so a LIVE analyst's
        // thesis-writer children were stamped PAPER and vanished from the
        // Runs page in Live mode (2026-06-03 PEAD SNOW/PACS/CRDO). The
        // analyst's tradingEnvironment is the authoritative book for any
        // work FK'd to that analyst — a LIVE analyst's dispatch is never
        // legitimately PAPER. The chat's own book is the screen's, so it never decides.
        environment:
          (ctx.runMode === "PRINCIPAL_CHAT" ? null : ctx.runEnvironment) ??
          (analyst.tradingEnvironment as "PAPER" | "LIVE"),
        ...(resolvedParentRunId ? { parentRunId: resolvedParentRunId } : {}),
        parameters: {
          ticker: T,
          mode,
          existingThesisId: existingThesisId ?? null,
          parentThesisId,
          reason,
          chatFound,
          ideaSource: args.source_link?.trim() ? { url: args.source_link.trim() } : null,
          parentRunId: resolvedParentRunId ?? null,
          dispatchedAt: new Date().toISOString(),
          promotionContext: effectivePromotionContext ?? null,
        } as object,
      },
      select: { id: true },
    });

    await inngest.send({
      name: "app/thesis.write.requested",
      data: {
        childRunId: childRun.id,
        ticker: T,
        analystId: analyst.id,
        mode,
        existingThesisId: existingThesisId ?? null,
        parentThesisId,
        reason,
        chatFound,
        ideaSource: args.source_link?.trim() ? { url: args.source_link.trim() } : null,
        parentRunId: resolvedParentRunId ?? null,
        promotionContext: effectivePromotionContext ?? null,
        ...(newWatchBrief ? { sentBrief: newWatchBrief } : {}),
      },
    });

    return {
      summary: `Dispatched thesis-writer for $${T} (${mode}) — child run ${childRun.id}${sentAs ? `. ${sentAs}` : ""}${writtenLately ? ` ${writtenLately}` : ""}`,
      data: {
        childRunId: childRun.id,
        ticker: T,
        mode,
        ...(sentAs ? { sentAs } : {}),
        ...(writtenLately ? { writtenLately } : {}),
        // V2 writer typical wall time (~200-250s observed target; see
        // docs/plans/THESIS_WRITER_V2.md). The old 90_000 was copied from
        // the V1 synthesis sub-call's budget and was fiction for the
        // pipeline as a whole.
        estimatedDurationMs: 240_000,
        // No `items`: its `ui` ("thesis-card") draws it as a row of the stocks
        // being written, in the run page's one table
        // (components/domain/writing-theses-table.tsx), not as prose. It used to
        // print the raw child run id, an ETA and two internal field names,
        // and never changed while the writer worked.
        analystName: analyst.name,
        ...(redFlag ? { redFlag } : {}),
      },
      sources: [],
    };
  },
});

/**
 * The serious filings on a candidate in the last 90 days, in one line —
 * shown before a writer is dispatched so discovery can't mint a thesis on a
 * company that just told the SEC its books are wrong. Null when clean.
 * Pure; exported for the test (PRAX's 2026-07-02 auditor change).
 */
export function redFlagLine(
  filings: Array<{ tier: string; filedDate: string; form: string; rootForm: string; items: string[]; url: string }>,
): string | null {
  const red = filings.filter((f) => f.tier === "RED").sort((a, b) => b.filedDate.localeCompare(a.filedDate));
  if (red.length === 0) return null;
  const lines = red.slice(0, 3).map((f) => `${describeFilingEvent(f)} filed ${f.filedDate} (${f.url})`);
  return `RED FLAG — a serious filing in the last 90 days: ${lines.join("; ")}. Read it before trusting the numbers; say in the thesis what it means.`;
}
