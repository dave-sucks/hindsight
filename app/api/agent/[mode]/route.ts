/**
 * Unified agent route — handles research-run, builder, and editor modes.
 *
 * GET /api/agent/research-run → live agent run (replaces /api/research/agent)
 * GET /api/agent/builder      → analyst builder chat (replaces /api/chat/analyst-builder)
 * GET /api/agent/editor       → analyst editor chat (replaces /api/chat/analyst-editor)
 *
 * Mode config (model, step limit, tool set) lives in lib/agent/modes.ts.
 * System prompts live there too. The route just assembles and streams.
 */

import { createUIMessageStream, createUIMessageStreamResponse, streamText, stepCountIs, hasToolCall, type ModelMessage, type ToolSet, type UIMessage } from "ai";
import { cachedMessages, cachedSystem, cachedTools, historyForModel } from "@/lib/agent/prompt-cache";
import { hideOldLookups, withFirstMessage, withNewestParts } from "@/lib/agent/old-lookups";
import { modelFor, toolsByName, toolsForModel } from "@/lib/agent/model";
import { waitUntil } from "@vercel/functions";
import { prisma } from "@/lib/prisma";
import { getAccountId, getUserRole } from "@/lib/auth/account";
import { createResearchTools } from "@/lib/agent/tools";
import { analystToolSettings, type AnalystToolSettings } from "@/lib/agent/tool-context";
import { dailyRunRequest, morningRunRequest } from "@/lib/agent/system-prompt";
import { buildConversation } from "@/lib/agent/engine/build";
import { firstMessages, withNewestCalls } from "@/lib/agent/engine/calls";
import type { SubjectOf } from "@/lib/agent/engine/types";
import { CHAT } from "@/lib/agent/engine/agents/chat";
import type { AgentId, SentPartManifest } from "@/lib/agent/engine/types";
import type { BriefAnalyst } from "@/lib/agent/analyst-brief";
import { loadSetupOverrides } from "@/lib/agent/knowledge/load-setup-overrides";
import { buildRunInput, type RunInput } from "@/lib/agent/run-input";
import { READ_ONLY_RUN_MODES } from "@/lib/runs/modes";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { analystScope } from "@/lib/agent/analyst-scope";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { loadSavedThread, saveTurn, stamped, turnOnThread } from "@/lib/agent/run-thread";
import { CHAT_STATUS, COMPLETED, endRun, endingOf, hitStepLimit, isTimeout } from "@/lib/agent/run-end";
import { checkWorkList, workListMissing, workListReminder, type WorkScope } from "@/lib/agent/work-list-check";
import { repeatRefusalGuard, repeatRefusalStop } from "@/lib/agent/repeat-refusal";
import { saveShown, shownBook, withShownFirst, type OnScreen } from "@/lib/agent/book-card";
import { getCurrentEnvironment } from "@/lib/actions/environment.actions";
import { MODES, BUILDER_SYSTEM_PROMPT, buildEditorSystemPrompt } from "@/lib/agent/modes";
import type { AgentMode } from "@/lib/agent/modes";
import { addTokenUsage, emptyTokenUsage, recordTokenUsage } from "@/lib/agent/token-usage";
import { suggestConfigFor } from "@/lib/agent/tools/suggest-config";
import { suggestPodcastConfigTool } from "@/lib/agent/tools/suggest-podcast-config";
import { PODCAST_BUILDER_SYSTEM_PROMPT } from "@/lib/podcast/builder-prompt";
import { buildPodcastSegmentRunPrompt } from "@/lib/podcast/segment-run-prompt";
import { finishSegment } from "@/lib/podcast/finish-segment";
import {
  buildPodcastEditorSystemPrompt,
  type EditorCurrentPodcast,
  type EditorCurrentSegment,
} from "@/lib/podcast/editor-prompt";
import { getSessionUser } from "@/lib/auth/session";
import { asksOf, asksSaved, withAsks } from "@/lib/agent/owners-yes";

// Vercel function timeout is set per-mode via route segment config.
// For the dynamic catch-all, we use the research-run limit (longest).
// 2026-05-15 — raised 300 → 800 with the Pro upgrade. Per-mode maxSteps
// in modes.ts still keeps each mode bounded; this is just the hard
// ceiling for the longest one (research-run).
export const maxDuration = 800;

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Ends a run the route is running that threw or broke mid-stream
 * (lib/agent/run-end.ts): a morning run that had answered its whole work
 * list first completed; anything else failed with what broke.
 */
async function markRunFailed(runId: string | undefined, mode: AgentMode, reason: string, timedOut = false, owes: (() => Promise<string | null>) | null = null) {
  if (!runId) return;
  const missing =
    mode === "research-run"
      ? owes ? await owes() : "It stopped before its work list could be checked."
      : "It stopped before it finished the segment.";
  if (await endRun(runId, endingOf({ timedOut, error: reason, missing }))) console.error(`[agent/${runId}] ❌ Ended: ${reason}`);
}

// ── Route ────────────────────────────────────────────────────────────────────

export async function POST(
  req: Request,
  { params }: { params: Promise<{ mode: string }> },
) {
  const t0 = Date.now();
  const { mode } = await params;

  if (
    ![
      "research-run",
      "builder",
      "editor",
      "principal",
      "podcast-builder",
      "podcast-segment-run",
      "podcast-editor",
    ].includes(mode)
  ) {
    return new Response(`Unknown mode: ${mode}`, { status: 400 });
  }

  const agentMode = mode as AgentMode;
  const modeConfig = MODES[agentMode];

  // ── Auth ─────────────────────────────────────────────────────────────────

  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const accountId = await getAccountId(user.id);
  if (!accountId) return new Response("No account", { status: 403 });

  // research-run, the chat (principal) and podcast-segment-run actually
  // mutate (place_trade / sell / add / write_segment_transcript).
  // Builder/editor modes are read-only — they suggest configs but never
  // persist. Gate VIEWER on the mutating subset. (`tactical` mode is
  // internal-only and doesn't enter via this route.)
  if (agentMode === "research-run" || agentMode === "principal" || agentMode === "podcast-segment-run") {
    const role = await getUserRole(user.id, accountId);
    if (role === "VIEWER") return new Response("Forbidden", { status: 403 });
  }

  let runId: string | undefined;
  let resolvedAnalystId: string | undefined;
  // Podcast feature — set when the route is handling a podcast-segment-run.
  // Threaded into ToolContext so write_segment_transcript knows which
  // segment to attribute the run to, and used for the segment's own save.
  let resolvedPodcastSegmentId: string | undefined;
  // Whether this request is the run itself, so the route ends it when it
  // stops (lib/agent/run-end.ts): the Run button's run or a segment's,
  // still open. A follow-up message on a run, or on one a job is running
  // (a trigger run, the Writer, the 10 AM run), never ends it.
  let runsTheRun = false;
  // What a morning run still owes, read when it ends (work-list-check.ts): null when nothing.
  let owes: (() => Promise<string | null>) | null = null;

  try {
    const body = await req.json();
    const messages = body.messages;
    runId = body.runId;
    const analystId: string | undefined = body.analystId;
    const config: Record<string, unknown> | undefined = body.config;
    const currentConfig: Record<string, unknown> | undefined = body.currentConfig;
    const modelOverride: string | undefined = body.modelOverride;
    // Client-minted, stable for the life of one chat session. Principal-chat
    // keys its ResearchRun on this so a conversation is ONE run instead of one
    // per message. See components/agent/AgentChat.tsx.
    const chatSessionId: string | undefined = body.chatSessionId;

    console.log(
      `[agent/${agentMode}] POST runId=${runId} analystId=${analystId} messages=${messages?.length ?? 0}${modelOverride ? ` model=${modelOverride}` : ""}`,
    );

    // ── Run environment + Alpaca credentials ───────────────────────────────
    // Must resolve env BEFORE creds: a LIVE run reads from a different
    // UserApiKey row than a PAPER run. Source of truth is ResearchRun.environment
    // (snapshot at run-create time) when a run row exists; otherwise default
    // PAPER. Builder/editor/podcast modes don't trade and stay PAPER.

    let runEnvironment: "PAPER" | "LIVE" = "PAPER";
    // The saved run's mode: a morning run's page (the cron's or the Run button's) sends the morning run's first message.
    let savedMode: string | null = null;
    // What the chat is about, once its scope is known: its up-front calls are made for it when the newest message is built.
    let chatSubject: SubjectOf<"chat"> | null = null;
    // A morning run's analyst and run input: its request is built once the run's tools are made, since its book is their get_stocks read.
    let morning: { subject: SubjectOf<"analyst">; runInput: RunInput } | null = null;
    if (runId) {
      // This account's own run: another account's run id reads as not found.
      const runRow = await prisma.researchRun.findFirst({
        where: { id: runId, accountId },
        select: { environment: true, agentConfigId: true, mode: true, status: true, source: true, podcastSegmentId: true },
      });
      // A run that takes no messages (its page has no composer).
      if (runRow && READ_ONLY_RUN_MODES.has(runRow.mode)) return new Response("This run takes no messages", { status: 403 });
      if (runRow) {
        runEnvironment = (runRow.environment as "PAPER" | "LIVE") ?? "PAPER";
        savedMode = runRow.mode;
        runsTheRun =
          runRow.status === "RUNNING" &&
          runRow.source === "MANUAL" &&
          (agentMode === "research-run" ? runRow.mode === "MORNING_PLAN" : agentMode === "podcast-segment-run" && runRow.podcastSegmentId != null);
      } else if (agentMode === "research-run") {
        return new Response("Run not found", { status: 404 });
      }
    }

    // `let`, not `const`: the principal-chat branch re-seeds runEnvironment
    // from the scoped analyst's book and re-resolves these creds. A fresh
    // scoped chat sends no runId, so the resolution above defaulted to
    // PAPER before the LIVE run is minted (see the principal branch below).
    let alpacaCreds =
      (await resolveAlpacaCredentials(user.id, runEnvironment)) ?? undefined;

    // ── System prompt + tools ──────────────────────────────────────────────

    let systemPrompt: string;
    // The parts of the instructions (and of a morning run's first message), when the agent engine built them; the rest of the conversation is the person's.
    let systemParts: SentPartManifest[] | undefined;
    // The agent whose record built them, kept with the request.
    let systemAgent: AgentId | undefined;
    // A morning run's first message (the analyst, the account, the book's week, the start of the day), sent in place of the Run button's "Run".
    let firstMessage: string | ModelMessage[] | undefined;
    // The analyst's fence and limits the tools enforce: the body's when no
    // analyst row is loaded, else the row's (analystToolSettings).
    let agentConfig: AnalystToolSettings = (config as AnalystToolSettings) || {};

    if (agentMode === "research-run") {
      // Load analyst config from DB
      resolvedAnalystId =
        analystId ||
        (runId
          ? (
              await prisma.researchRun.findFirst({
                where: { id: runId, accountId },
                select: { agentConfigId: true },
              })
            )?.agentConfigId ?? undefined
          : undefined);

      // What the model reads about the analyst (lib/agent/analyst-brief.ts):
      // the row itself when there is one, else whatever the body sent.
      let briefAnalyst: BriefAnalyst & { tradingEnvironment?: string | null } = (config as BriefAnalyst) || {};
      if (resolvedAnalystId) {
        const ac = await prisma.agentConfig.findFirst({
          where: { id: resolvedAnalystId, accountId },
        });
        // An analyst that isn't on this account gets no run: its tools would write under it.
        if (!ac) return new Response(`Analyst ${resolvedAnalystId} not found or not in this account.`, { status: 404 });
        briefAnalyst = { ...ac, setupOverrides: await loadSetupOverrides(ac.accountId) };
        const watchlistSymbols = await getWatchlistSymbols(ac.id);
        agentConfig = analystToolSettings(ac, watchlistSymbols);
      }

      const runInput = resolvedAnalystId
        ? await buildRunInput(resolvedAnalystId, user.id, alpacaCreds)
        : null;

      if (runInput) {
        console.log(
          `[agent/${agentMode}] positions=${runInput.portfolio.positions.length} watchlist=${runInput.watchlist.length} theses=${runInput.activeTheses.length}`,
        );
      }

      // An analyst's run: its request is built once its tools are made (below). With no analyst, the body's.
      if (resolvedAnalystId && runInput) {
        morning = {
          subject: { kind: "analyst", userId: user.id, accountId, environment: briefAnalyst.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER", analystId: resolvedAnalystId },
          runInput,
        };
        systemPrompt = "";
      } else {
        const daily = dailyRunRequest(briefAnalyst, {
          portfolio: { cash: 0, buyingPower: 0, portfolioValue: 0, positions: [], exposure: { long: 0, short: 0, net: 0, utilizationPct: 0 } },
          watchlist: [],
          activeTheses: [],
          triggersFiredSinceLastRun: [],
          triggersMatchingNow: [],
        });
        systemPrompt = daily.instructions;
        systemParts = daily.parts.filter((p) => p.where === "instructions");
        systemAgent = daily.agent;
      }

    } else if (agentMode === "builder") {
      systemPrompt = BUILDER_SYSTEM_PROMPT;
      if (currentConfig) {
        systemPrompt += `\n\n## Current Configuration (user is editing an existing analyst)\n\`\`\`json\n${JSON.stringify(currentConfig, null, 2)}\n\`\`\`\nThe user wants to modify this analyst. Only change what they ask for. Call suggest_config with the full updated config.`;
      }
      resolvedAnalystId = undefined;

    } else if (agentMode === "principal") {
      // Principal chat — the operator co-pilot. Two scopes:
      //   • UNSCOPED (no analystId on body): the Master Chat. Its own run row;
      //     each write acts for the stock's own analyst (analyst-scope.ts).
      //   • SCOPED (body.analystId present): chat is pinned to one
      //     analyst. Route creates a ResearchRun(mode=PRINCIPAL_CHAT,
      //     agentConfigId=<id>) so every write tool's runId FK works the
      //     same way it does in the daily run. Analyst config + watchlist
      //     + position tickers flow through ctx.
      resolvedAnalystId = analystId;

      // Context follows the SCOPE, not the mode name (DAV-207 standing law):
      // pinned, the analyst and its book; at the portfolio level, each
      // analyst's room (the chat's up-front calls, lib/agent/engine/agents/chat.ts).
      if (resolvedAnalystId) {
        const ac = await prisma.agentConfig.findFirst({
          where: { id: resolvedAnalystId, accountId },
        });
        if (!ac) {
          return new Response(
            `Analyst ${resolvedAnalystId} not found or not in this account.`,
            { status: 404 },
          );
        }
        // ── Principal-chat env authority (P1-16) ──────────────────────────
        // The scoped analyst's CURRENT tradingEnvironment is the book this
        // chat trades in. The env block at the top of POST defaulted
        // runEnvironment to PAPER because a fresh scoped chat sends no runId
        // (AgentChat only puts runId on the body when resuming), and the
        // PRINCIPAL_CHAT run row isn't minted until a few lines below. Left
        // unset, ctx.runEnvironment threads through as the *string* "PAPER"
        // (never undefined) — so a LIVE analyst's chat-initiated
        // sell / add silently no-op against the empty
        // paper book, place_trade executes in paper, the portfolio read
        // shows an empty book, and dispatch_thesis_research stamps children
        // PAPER (the #380 symptom). Because the value is "PAPER" and not
        // nullish, a tool-level `ctx.runEnvironment ?? analyst.tradingEnvironment`
        // fallback (e.g. #380's) can't fire — the only correct place to fix
        // this is here, where the scoped analyst is known. Seed from the
        // analyst and re-resolve creds before the tools are built.
        // The tools' fence, limits, book and keys: the same helper the Master Chat's writes use.
        const scope = await analystScope(ac, user.id);
        ({ runEnvironment, alpacaCreds } = scope);
        agentConfig = scope;

        // ── The seat's book (DAV-207 Move 1) ─────────────────────────────
        // A chat pinned to an analyst is that analyst's desk: its book rides
        // on each message, as a morning run's context does. Fail-open: a
        // read that fails says so in one line and nothing else.
        //
        // 2026-08-25: a Catalyst triage run in this exact scope graded 13
        // candidates without ever calling get_stocks or
        // reading the portfolio, scored them on the scout's approval record
        // instead of our P&L, and wrote 20 PASS rows. A tool the agent MAY
        // call is not context — hand it over.
        // Create or reuse a PRINCIPAL_CHAT ResearchRun for this scoped
        // session. Account-scoped: only reuse runs owned by THIS account.
        // Scope-flip mid-chat invalidates the runId (different agentConfig).
        //
        // Second lookup key: the client-minted chatSessionId. Without it a
        // fresh chat POSTs with no runId every turn and the block below is
        // skipped entirely, so `if (!runId)` minted a new run per message —
        // one conversation rendered as N identical rows in Recent Chats.
        // Reusing "the most recent run for this analyst" instead would be
        // worse: starting a genuinely new chat would overwrite the previous
        // conversation's thread row.
        if (!runId && chatSessionId) {
          const bySession = await prisma.researchRun.findFirst({
            where: {
              accountId,
              mode: "PRINCIPAL_CHAT",
              agentConfigId: resolvedAnalystId,
              parameters: { path: ["chatSessionId"], equals: chatSessionId },
            },
            select: { id: true },
          });
          if (bySession) runId = bySession.id;
        }
        if (runId) {
          const existing = await prisma.researchRun.findFirst({
            where: {
              id: runId,
              accountId,
              mode: "PRINCIPAL_CHAT",
              agentConfigId: resolvedAnalystId,
            },
            select: { id: true },
          });
          if (!existing) {
            // Fall back to the most recent open PRINCIPAL_CHAT for this
            // (account, analyst) — keeps stale client runIds from spawning
            // a new row on every message after a scope flip.
            const recent = await prisma.researchRun.findFirst({
              where: {
                accountId,
                mode: "PRINCIPAL_CHAT",
                agentConfigId: resolvedAnalystId,
              },
              orderBy: { startedAt: "desc" },
              select: { id: true },
            });
            runId = recent?.id;
          }
        }
        if (!runId) {
          // Snapshot the analyst's environment at run-create time, same
          // pattern as research-run. Principal-chat writes go through
          // place_trade etc. which read run.environment for PAPER vs LIVE.
          // A chat has no status (lib/agent/run-end.ts): CHAT_STATUS, once.
          const newRun = await prisma.researchRun.create({
            data: {
              userId: user.id,
              accountId,
              agentConfig: { connect: { id: resolvedAnalystId } },
              source: "MANUAL",
              status: CHAT_STATUS,
              mode: "PRINCIPAL_CHAT",
              environment: (ac.tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER",
              parameters: (chatSessionId ? { chatSessionId } : {}) as object,
            },
            select: { id: true },
          });
          runId = newRun.id;
        }
      } else {
        // Unscoped (portfolio-level) chat. It still gets a ResearchRun so the
        // conversation is PERSISTED and resumable — previously this branch set
        // runId = undefined and nothing was ever written, so every unscoped
        // chat vanished the moment you navigated away (0 unscoped rows in the
        // DB, all time). agentConfigId stays null; loadChatThread already
        // returns analystId: null, and listRecentChats lists them with the
        // rest.
        //
        // Giving these chats a real runId DOES remove the accidental write
        // block that used to exist here (the sentinel runId FK-violated on
        // TradeDecision). The block is now explicit — see
        // UNSCOPED_BLOCKED_WRITES where the tool allowlist is filtered.
        //
        // Its book is the one the app has selected, the book every page
        // shows (environment.actions.ts). It used to stay PAPER whatever the
        // screen showed, so on a LIVE account its portfolio read was empty.
        runEnvironment = await getCurrentEnvironment();
        alpacaCreds = (await resolveAlpacaCredentials(user.id, runEnvironment)) ?? undefined;
        if (!runId && chatSessionId) {
          const bySession = await prisma.researchRun.findFirst({
            where: {
              accountId,
              mode: "PRINCIPAL_CHAT",
              agentConfigId: null,
              parameters: { path: ["chatSessionId"], equals: chatSessionId },
            },
            select: { id: true },
          });
          if (bySession) runId = bySession.id;
        }
        if (!runId) {
          const newRun = await prisma.researchRun.create({
            data: {
              userId: user.id,
              accountId,
              source: "MANUAL",
              status: CHAT_STATUS,
              mode: "PRINCIPAL_CHAT",
              environment: runEnvironment,
              parameters: (chatSessionId ? { chatSessionId } : {}) as object,
            },
            select: { id: true },
          });
          runId = newRun.id;
        }
      }

      // Its instructions and its newest message are built together, when the message is (below).
      chatSubject = { kind: "chat", userId: user.id, accountId, environment: runEnvironment, analystId: resolvedAnalystId ?? null };
      systemPrompt = "";

    } else if (agentMode === "podcast-builder") {
      systemPrompt = PODCAST_BUILDER_SYSTEM_PROMPT;
      resolvedAnalystId = undefined;

    } else if (agentMode === "podcast-editor") {
      // The edit page passes the podcast id on body.podcastId AND a
      // currentConfig blob mirroring the builder shape. We re-load the
      // canonical state from the DB so the prompt sees authoritative
      // segments + monitors, not a stale client snapshot.
      const podcastId: string | undefined = body.podcastId;
      if (!podcastId) {
        return new Response(
          "podcast-editor requires a podcastId on the request body.",
          { status: 400 },
        );
      }
      const podcast = await prisma.podcast.findFirst({
        where: { id: podcastId, accountId },
        include: {
          segments: {
            orderBy: { orderIndex: "asc" },
            include: {
              monitors: {
                select: { id: true, name: true, type: true, config: true },
                orderBy: { createdAt: "asc" },
              },
            },
          },
        },
      });
      if (!podcast) {
        return new Response("Podcast not found.", { status: 404 });
      }
      const editorPodcast: EditorCurrentPodcast = {
        id: podcast.id,
        name: podcast.name,
        description: podcast.description,
        hostStyle: podcast.hostStyle,
        cadence: podcast.cadence,
      };
      const editorSegments: EditorCurrentSegment[] = podcast.segments.map((s) => {
        const domainMonitors: Array<{ name: string; domain: string }> = [];
        const searchMonitors: Array<{ name: string; query: string }> = [];
        for (const m of s.monitors) {
          const cfg = (m.config as Record<string, unknown> | null) ?? {};
          if (m.type === "DOMAIN" && typeof cfg.domain === "string") {
            domainMonitors.push({ name: m.name, domain: cfg.domain });
          } else if (m.type === "SEARCH" && typeof cfg.query === "string") {
            searchMonitors.push({ name: m.name, query: cfg.query });
          }
        }
        return {
          id: s.id,
          name: s.name,
          description: s.description,
          segmentPrompt: s.segmentPrompt,
          targetSeconds: s.targetSeconds,
          topics: s.topics,
          excludeTopics: s.excludeTopics,
          enabled: s.enabled,
          domainMonitors,
          searchMonitors,
        };
      });
      systemPrompt = buildPodcastEditorSystemPrompt(editorPodcast, editorSegments);
      resolvedAnalystId = undefined;

    } else if (agentMode === "podcast-segment-run") {
      // Resolve segment from runId or body. Mirrors the research-run flow,
      // but uses podcastSegmentId instead of agentConfigId.
      const bodySegmentId: string | undefined = body.podcastSegmentId;
      resolvedPodcastSegmentId =
        bodySegmentId ||
        (runId
          ? (
              await prisma.researchRun.findFirst({
                where: { id: runId },
                select: { podcastSegmentId: true },
              })
            )?.podcastSegmentId ?? undefined
          : undefined);

      if (!resolvedPodcastSegmentId) {
        return new Response(
          "podcast-segment-run requires a podcastSegmentId (via body or via the run row).",
          { status: 400 },
        );
      }

      const segment = await prisma.podcastSegment.findFirst({
        where: { id: resolvedPodcastSegmentId, accountId },
        include: { podcast: true },
      });
      if (!segment) {
        return new Response("Podcast segment not found.", { status: 404 });
      }

      // Last transcript title + most-recent briefing for continuity.
      // Mirror of how analyst runs load AnalystBriefing into buildRunInput.
      // Briefing fetch is wrapped in try/catch so a missing table (migration
      // lag during deploy) degrades to "no continuity" instead of crashing
      // the run. Segment table is required — if that's missing we have
      // bigger problems and the segment lookup above will already have
      // failed.
      const lastTranscript = await prisma.segmentTranscript.findFirst({
        where: { segmentId: segment.id },
        orderBy: { createdAt: "desc" },
        select: { title: true },
      });
      let priorBriefing: {
        narrative: string;
        followUps: unknown;
        generatedAt: Date;
      } | null = null;
      try {
        priorBriefing = await prisma.podcastSegmentBriefing.findFirst({
          where: { segmentId: segment.id },
          orderBy: { generatedAt: "desc" },
          select: { narrative: true, followUps: true, generatedAt: true },
        });
      } catch (briefErr) {
        console.warn(
          `[agent/podcast-segment-run] briefing lookup failed (likely migration lag) — continuing without continuity context:`,
          briefErr instanceof Error ? briefErr.message : briefErr,
        );
      }

      systemPrompt = buildPodcastSegmentRunPrompt({
        podcast: {
          name: segment.podcast.name,
          description: segment.podcast.description,
          hostStyle: segment.podcast.hostStyle,
          cadence: segment.podcast.cadence,
        },
        segment: {
          name: segment.name,
          description: segment.description,
          segmentPrompt: segment.segmentPrompt,
          targetSeconds: segment.targetSeconds,
          topics: segment.topics,
          excludeTopics: segment.excludeTopics,
        },
        lastTranscriptTitle: lastTranscript?.title ?? null,
        priorBriefing: priorBriefing
          ? {
              narrative: priorBriefing.narrative,
              followUps: Array.isArray(priorBriefing.followUps)
                ? (priorBriefing.followUps as Array<{
                    topic: string;
                    why: string;
                    priority: "HIGH" | "NORMAL";
                  }>)
                : [],
              generatedAt: priorBriefing.generatedAt,
            }
          : null,
      });
      // Segment runs don't carry an analystId.
      resolvedAnalystId = undefined;

    } else {
      // editor
      systemPrompt = buildEditorSystemPrompt(currentConfig ?? {});
      resolvedAnalystId = analystId;
    }

    // ── Build tools ─────────────────────────────────────────────────────────

    // Open positions attributed to this analyst — fed to get_stocks so
    // the universe check short-circuits to in-scope for held tickers. Without
    // this, a ticker held by an analyst whose sector fence doesn't exactly
    // match Finnhub's reported sector gets flagged "outside universe" and
    // quietly dropped from analysis.
    const positionTickers = resolvedAnalystId
      ? (
          await prisma.position.findMany({
            where: {
              accountId,
              analystId: resolvedAnalystId,
              status: "OPEN",
            },
            select: { symbol: true },
            distinct: ["symbol"],
          })
        ).map((p) => p.symbol)
      : [];

    // Map the HTTP agentMode to the ResearchRun.mode string the tool layer
    // expects. Tactical is event-driven and doesn't enter via this route,
    // so no INTRADAY_TACTICAL branch here.
    const runMode: string | undefined =
      agentMode === "research-run"
        ? "MORNING_PLAN"
        : agentMode === "principal"
          ? "PRINCIPAL_CHAT"
          : agentMode === "podcast-segment-run"
            ? "PODCAST_SEGMENT_RUN"
            : undefined;

    // The run's scope, the one get_stocks reads the book with: the work-list check reads the same.
    const work: WorkScope = { userId: user.id, runEnvironment, alpacaCreds, accountId, maxOpenPositions: (agentConfig.maxOpenPositions as number) ?? undefined };
    const workAnalystId = resolvedAnalystId;
    if (morning && runId && workAnalystId) owes = async () => workListMissing(await checkWorkList(runId!, workAnalystId, work));

    // Allow client to override model (validated to known model IDs).
    // gpt-5.5 added 2026-05-15 alongside the research-run / tactical model
    // swap. The in-chat model switcher uses this list to gate selections.
    const ALLOWED_OVERRIDES = ["gpt-5.5", "gpt-4o", "gpt-4o-mini", "claude-sonnet-4-6", "claude-opus-4-6"];
    const effectiveModel = (modelOverride && ALLOWED_OVERRIDES.includes(modelOverride))
      ? modelOverride
      : modeConfig.model;

    const allTools = createResearchTools({
      runId: runId || agentMode,
      userId: user.id,
      accountId,
      analystId: resolvedAnalystId,
      podcastSegmentId: resolvedPodcastSegmentId,
      runMode,
      watchlist: (agentConfig.watchlist as string[]) ?? [],
      positionTickers,
      exclusionList: (agentConfig.exclusionList as string[]) ?? [],
      sectors: (agentConfig.sectors as string[]) ?? [],
      marketCapMin: (agentConfig.marketCapMin as number | null) ?? null,
      marketCapMax: (agentConfig.marketCapMax as number | null) ?? null,
      tradeSize: (agentConfig.tradeSize as number) ?? undefined,
      maxPositionTotal: (agentConfig.maxPositionTotal as number) ?? undefined,
      maxOpenPositions: (agentConfig.maxOpenPositions as number) ?? undefined,
      alpacaCreds,
      runEnvironment,
    });

    // Filter by allowlist if mode restricts tools
    // By name (lib/agent/model.ts): `web_search` is the model's own search, for the model this chat runs on.
    const filteredTools = modeConfig.toolAllowlist ? toolsByName(effectiveModel, modeConfig.toolAllowlist, allTools) : allTools;

    // Layer in mode-specific "suggest" tools that aren't part of the
    // createResearchTools registry (they're plain `tool()` calls, not
    // defineTool factories — they don't need ToolContext).
    const tools: Record<string, unknown> = { ...filteredTools };

    // A run's page saves its thread (below), and that thread is the record of the turns before this one: the
    // browser's copy can hold an answer cut short by a Stop while the server finished and saved it (run-thread.ts).
    const savesThread = (agentMode === "research-run" || agentMode === "podcast-segment-run" || agentMode === "principal") && !!runId;
    // The person's new message is timed now, when it arrives (run-thread.ts).
    const sent = stamped((messages ?? []) as UIMessage[]);
    const history = savesThread ? turnOnThread(await loadSavedThread(runId!), sent).history : sent;

    // The book a morning run's first turn carries, saved for the top of its page and sent to the live page first.
    let bookShown: unknown = null;
    // A morning run's request: its facts read for the analyst, its book through this run's own get_stocks.
    if (morning) {
      const contextRun: Parameters<typeof morningRunRequest>[0] = { subject: morning.subject, now: new Date(), toolset: allTools as ToolSet };
      const daily = await morningRunRequest(contextRun, morning.runInput);
      systemPrompt = daily.instructions;
      // Another run's page (a trigger run, the Writer) keeps that run's own first message.
      // Its up-front calls, when its record lists any, go before it as earlier calls (lib/agent/engine/calls.ts).
      if (savedMode === "MORNING_PLAN") firstMessage = daily.calls?.length ? firstMessages(daily) : daily.message;
      // The live page's thread has no up-front calls: the book it read is drawn at its top.
      if (firstMessage != null && !history.some((m) => m.role === "assistant")) {
        const reads = (daily.calls ?? []).filter((c) => c.tool === "get_stocks" && (c.output as { ok?: boolean } | null)?.ok).map((c) => c.output as OnScreen);
        bookShown = shownBook(reads[0] ?? null, reads[1] ?? null);
        await saveShown(runId, bookShown);
      }
      systemParts = firstMessage != null ? daily.parts : daily.parts.filter((p) => p.where === "instructions");
      systemAgent = daily.agent;
    }
    if (modeConfig.hasSuggestConfig) {
      // The builder makes an analyst; the editor changes one.
      tools.suggest_config = suggestConfigFor(agentMode === "builder" ? "builder" : "editor");
    }
    if (agentMode === "podcast-builder" || agentMode === "podcast-editor") {
      tools.suggest_podcast_config = suggestPodcastConfigTool;
    }

    // ── Stream ──────────────────────────────────────────────────────────────

    // Explicit promise so waitUntil keeps the function alive until onFinish
    // completes all its async DB work (status updates + message persistence).
    // result.response alone may resolve before the async onFinish body finishes.
    let resolveOnFinish: () => void;
    const onFinishPromise = new Promise<void>((resolve) => {
      resolveOnFinish = resolve;
    });

    // ── toolStats aggregator (Session 4 — observability) ────────────────────
    // Collects per-tool call count / latency / error count across the run so
    // run failure triage can see what the agent actually did. Persisted into
    // ResearchRun.parameters.toolStats in onFinish (merged; doesn't overwrite
    // the existing config snapshot).
    const toolStats: Record<string, { count: number; totalLatencyMs: number; errors: number }> = {};
    const failedToolCalls: Array<{ toolName: string; error: string; at: string }> = [];
    let lastStepTimeMs = t0;

    // A tool missing from this set (a turn under another scope) passes its result through as is.
    // The chat is one long thread: it reads the time on each message and never an old lookup.
    const askedAt = new Date();
    let modelMessages: ModelMessage[];
    if (agentMode === "principal" && chatSubject) {
      // The chat's up-front calls, made for its scope on each message, go just before the newest one, the date line in front of it.
      const { request: chat, newest } = await buildConversation(CHAT, { now: askedAt, environment: runEnvironment }, { subject: chatSubject, now: askedAt, toolset: allTools as ToolSet });
      systemPrompt = chat.instructions;
      systemAgent = chat.agent;
      systemParts = [...chat.parts, ...newest.parts];
      modelMessages = withNewestCalls(withNewestParts(await historyForModel(hideOldLookups(history, askedAt), tools as ToolSet), newest.texts), newest.calls);
    } else {
      modelMessages = await historyForModel(history, tools as ToolSet);
      // The cron and the Run button send the morning run the same first message.
      if (firstMessage != null) modelMessages = withFirstMessage(modelMessages, firstMessage);
    }

    const effectiveProvider = effectiveModel.startsWith("claude") ? "anthropic" : "openai";

    const resolvedModel = modelFor(effectiveModel, { runId, call: "Message", source: `agent/${agentMode}`, replace: true, parts: systemParts, agent: systemAgent });

    // Every request of this turn, recorded on the run row in onFinish and
    // added to the turns before it (token-usage.ts). Builder and editor
    // chats have no run row and are not recorded.
    const tokenUsage = emptyTokenUsage();
    // The owner's yes in his chat (owners-yes.ts): what each call that waits for him asked, for the page and the
    // saved thread; and every result as its tool returned it, the call he approved included, which the SDK runs
    // before the turn's first step and so in no step's results.
    const askOf = asksOf(tools);
    const ran: Array<{ toolCallId: string; output: unknown }> = [];
    // One turn of the loop: the first from the messages, a second from the work-list message.
    const turn = (msgs: ModelMessage[], model: typeof resolvedModel, maxSteps: number) => streamText({
      model,
      // Anthropic gets its thinking budget.
      ...(effectiveProvider === "anthropic" &&
      modeConfig.thinkingBudget != null
        ? {
            providerOptions: {
              anthropic: {
                thinking: { type: "enabled", budgetTokens: modeConfig.thinkingBudget },
              },
            },
          }
        : {}),
      // Low temperature for research-run consistency — the agent should follow
      // the stage contract deterministically, not riff on it.
      ...(agentMode === "research-run" && { temperature: 0.2 }),
      system: cachedSystem(effectiveProvider, systemPrompt),
      messages: msgs,
      prepareStep: ({ messages: stepMessages }) => ({ messages: cachedMessages(effectiveProvider, stepMessages) }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tools: cachedTools(effectiveProvider, toolsForModel(effectiveModel, undefined, tools)) as any,
      // Stop the run when:
      //   • we hit the per-mode step ceiling, OR
      //   • the agent calls ask_question (the user must answer before
      //     the agent does anything else — without this stop the model
      //     keeps narrating after the question, which lands as orphaned
      //     prose under the QuestionFlow card and breaks the chat if
      //     the user clicks an option mid-stream).
      // ai SDK v6 accepts an array of StopConditions; first to fire
      // wins. hasToolCall("ask_question") is the SDK helper.
      //
      // For builder/editor, also stop on the terminal "suggest" tool —
      // suggest_config / suggest_podcast_config are the END of the
      // configuration flow. Without these stops the agent kept going
      // after suggest_config and fired a late ask_question, which then
      // blocked the chat because it was waiting on an answer to a
      // question it never should have asked. The right panel showed a
      // valid analyst draft; the middle showed a stalled question card;
      // the user couldn't proceed either way. Fixed by terminating the
      // run the moment the suggest tool fires.
      stopWhen: [
        stepCountIs(maxSteps),
        // The morning run stops on the same refused call a third time, on the Run button as at 10 AM (morning-research.ts).
        ...(agentMode === "research-run" ? [repeatRefusalGuard.stopWhen] : []),
        hasToolCall("ask_question"),
        ...(modeConfig.hasSuggestConfig ? [hasToolCall("suggest_config")] : []),
        ...(agentMode === "podcast-builder" || agentMode === "podcast-editor"
          ? [hasToolCall("suggest_podcast_config")]
          : []),
      ],

      experimental_onToolCallFinish(event) {
        if (event.success) ran.push({ toolCallId: event.toolCall.toolCallId, output: event.output });
      },

      onStepFinish({ stepNumber, toolCalls, toolResults, text, finishReason, usage }) {
        addTokenUsage(tokenUsage, usage);
        const now = Date.now();
        const elapsed = now - t0;
        const stepLatencyMs = now - lastStepTimeMs;
        lastStepTimeMs = now;

        const toolNames = toolCalls.map((tc) => tc.toolName).join(", ") || "none";
        console.log(
          `[agent/${agentMode}] STEP #${stepNumber} elapsed=${elapsed}ms tools=[${toolNames}] finish=${finishReason} tokens=${usage?.totalTokens ?? "?"}`,
        );
        if (agentMode === "research-run" && elapsed > 240_000) {
          console.warn(
            `[agent/${agentMode}] ⚠️ TIMEOUT WARNING: step #${stepNumber} at ${(elapsed / 1000).toFixed(0)}s`,
          );
        }

        // Aggregate toolStats — attribute step wall time across this step's
        // tool calls, inspect tool results for ok:false errors. Approximate
        // for parallel calls (each gets credited the full step delta) but
        // directionally correct for the "which tools eat time" diagnostic.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const results = (toolResults ?? []) as Array<any>;
        for (const call of toolCalls) {
          const bucket = toolStats[call.toolName] ?? { count: 0, totalLatencyMs: 0, errors: 0 };
          bucket.count += 1;
          bucket.totalLatencyMs += stepLatencyMs;
          toolStats[call.toolName] = bucket;
        }
        for (const r of results) {
          // AI SDK v6 shape: { toolCallId, toolName, output } where `output`
          // is our ToolResult<T> envelope. Legacy field name `result` is
          // checked as a fallback defensively.
          const out = (r?.output ?? r?.result) as { ok?: boolean; error?: string } | undefined;
          if (out && out.ok === false) {
            const bucket = toolStats[r.toolName] ?? { count: 0, totalLatencyMs: 0, errors: 0 };
            bucket.errors += 1;
            toolStats[r.toolName] = bucket;
            failedToolCalls.push({
              toolName: r.toolName ?? "unknown",
              error: String(out.error ?? "").slice(0, 500),
              at: new Date().toISOString(),
            });
            // Keep only the last 3 failures — cheap triage sample, not a log.
            while (failedToolCalls.length > 3) failedToolCalls.shift();
          }
        }
      },

      onError({ error }) {
        const elapsed = Date.now() - t0;
        const msg = error instanceof Error ? error.message : String(error);
        console.error(`[agent/${agentMode}] ❌ STREAM ERROR elapsed=${elapsed}ms: ${msg}`);
        if ((agentMode === "research-run" || agentMode === "podcast-segment-run") && runsTheRun) {
          waitUntil(markRunFailed(runId, agentMode, `Stream error after ${(elapsed / 1000).toFixed(0)}s: ${msg}`, isTimeout(error), owes));
        }
        resolveOnFinish!();
      },

    });


    type Steps = Awaited<ReturnType<typeof turn>["steps"]>;
    // The end of this request, once its turns are done: the run's ending, its numbers and its thread.
    const finish = async ({ response, steps, finishReason }: { response: { messages: ModelMessage[] } | undefined; steps: Steps; finishReason: string }) => {
      const elapsed = Date.now() - t0;
      console.log(
        `[agent/${agentMode}] ✅ onFinish elapsed=${elapsed}ms reason=${finishReason} steps=${steps.length}`,
      );

      // Builder/editor have no ResearchRun. A chat has one, for its
      // thread and token use, and no status.
      if (
        (agentMode !== "research-run" &&
          agentMode !== "podcast-segment-run" &&
          agentMode !== "principal") ||
        !runId
      ) {
        resolveOnFinish!();
        return;
      }

      try {
        if (agentMode === "research-run") {
          // How the run ended (lib/agent/run-end.ts): a morning run owes a
          // note or a trade on every stock its work list named. A follow-up
          // on a run that already ended changes nothing.
          const ending = runsTheRun
            ? endingOf({
                repeatRefusal: repeatRefusalStop(steps as never),
                hitStepLimit: hitStepLimit(steps, modeConfig.maxSteps),
                missing: owes ? await owes() : "It stopped before its work list could be checked.",
              })
            : COMPLETED;
          const finalStatus = ending.failed === null ? "COMPLETE" : "FAILED";
          if (runsTheRun && (await endRun(runId, ending))) console.log(`[agent/${agentMode}] Run ${runId} ended ${finalStatus}${ending.failed ? ` (${ending.failed})` : ""}.`);

          // Persist toolStats into ResearchRun.parameters (merge — don't
          // clobber the config snapshot). Thin-run warning only.
          try {
            const totalToolCalls = Object.values(toolStats).reduce((s, b) => s + b.count, 0);
            const durationMs = Date.now() - t0;
            if (finalStatus === "COMPLETE" && (totalToolCalls < 5 || durationMs < 60_000)) {
              console.warn(
                `[agent/${agentMode}] ⚠️ THIN RUN runId=${runId} tool_calls=${totalToolCalls} duration_ms=${durationMs}`,
              );
            }
            const existing = await prisma.researchRun.findFirst({
              where: { id: runId },
              select: { parameters: true },
            });
            const existingParams =
              existing?.parameters && typeof existing.parameters === "object"
                ? (existing.parameters as Record<string, unknown>)
                : {};
            await prisma.researchRun.update({
              where: { id: runId },
              data: {
                parameters: {
                  ...existingParams,
                  toolStats: {
                    totalToolCalls,
                    durationMs,
                    byTool: toolStats,
                    failedToolCalls,
                  },
                } as object,
              },
            });
          } catch (err) {
            console.error(`[agent/${agentMode}] Failed to persist toolStats:`, err);
          }
        } else if (agentMode === "podcast-segment-run" && runsTheRun) {
          // The segment's stream finished, so the run did: its own save, then its ending.
          if (resolvedPodcastSegmentId) await finishSegment({ runId, segmentId: resolvedPodcastSegmentId, userId: user.id, accountId });
          await endRun(runId, COMPLETED);
        }
        // A chat has no status: its answer ended, and the thread below keeps it.

        // After the toolStats merge above, which reads and rewrites
        // `parameters`; this adds to the turns before it.
        await recordTokenUsage(runId, tokenUsage, effectiveModel);

        // Persist messages (run-thread.ts): the saved thread, the person's new
        // message, then this turn from the server's own finished stream.
        // Each approval request keeps its question, and the call the owner approved its result as the screen got it.
        await saveTurn(runId!, sent, { messages: response?.messages ? asksSaved(response.messages, askOf) : response?.messages, steps: [...steps, { toolResults: ran }] }, `agent/${agentMode}`);
      } finally {
        resolveOnFinish!();
      }
    };

    const first = turn(modelMessages, resolvedModel, modeConfig.maxSteps);
    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        // The answer carries the time it began, for the page's timestamp on it (run-thread.ts `stamped`).
        const begunAt = new Date().toISOString();
        writer.merge(withAsks(first.toUIMessageStream({ sendFinish: false, messageMetadata: ({ part }) => (part.type === "start" ? { createdAt: begunAt } : undefined) }), askOf));
        let steps: Steps;
        let said: ModelMessage[];
        let finishReason: string;
        try {
          steps = await first.steps;
          said = (await first.response).messages;
          finishReason = await first.finishReason;
        } catch {
          // The stream broke: onError ended the run and let the request go.
          resolveOnFinish!();
          return;
        }
        // A morning run's runner checks the work list when the model stops (work-list-check.ts): stocks
        // still owed get one message naming them, once, and the loop goes on in the same reply.
        const reminder = morning && runsTheRun && resolvedAnalystId
          ? workListReminder(await checkWorkList(runId!, resolvedAnalystId, work), steps, modeConfig.maxSteps)
          : null;
        if (reminder) {
          const asked: ModelMessage = { role: "user", content: [{ type: "text", text: reminder }] };
          const model = modelFor(effectiveModel, { runId, call: "Work list", source: `agent/${agentMode}`, replace: true, parts: systemParts, agent: systemAgent });
          const second = turn([...modelMessages, ...said, asked], model, modeConfig.maxSteps - steps.length);
          writer.merge(withAsks(second.toUIMessageStream({ sendStart: false }), askOf));
          try {
            steps = [...steps, ...(await second.steps)];
            said = [...said, asked, ...(await second.response).messages];
            finishReason = await second.finishReason;
          } catch {
            resolveOnFinish!();
            return;
          }
        } else {
          writer.write({ type: "finish" });
        }
        await finish({ response: { messages: said }, steps, finishReason });
      },
    });

    if (
      agentMode === "research-run" ||
      agentMode === "podcast-segment-run" ||
      (agentMode === "principal" && runId)
    ) {
      // Wait for BOTH the response stream AND the onFinish async work (message
      // persistence). result.response alone may resolve before onFinish completes
      // its DB writes, causing Vercel to kill the function and lose messages.
      waitUntil(onFinishPromise);
    }

    return createUIMessageStreamResponse({ stream: bookShown == null ? stream : withShownFirst(stream, bookShown) });
  } catch (err) {
    const elapsed = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[agent/${agentMode}] ❌ UNHANDLED ERROR elapsed=${elapsed}ms: ${msg}`);
    // A chat's broken answer is this response's error, shown in the chat; the chat itself has no ending.
    if ((agentMode === "research-run" || agentMode === "podcast-segment-run") && runsTheRun) {
      waitUntil(markRunFailed(runId, agentMode, `Route error: ${msg}`, false, owes));
    }
    return new Response(`Agent error: ${msg}`, { status: 500 });
  }
}
