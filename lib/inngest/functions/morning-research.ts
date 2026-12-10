import { inngest } from "@/lib/inngest/client";
import { prisma } from "@/lib/prisma";
import { generateText, stepCountIs, type ModelMessage, type ToolSet } from "ai";
import { repeatRefusalGuard, repeatRefusalStop } from "@/lib/agent/repeat-refusal";
import { endRun, endingOf, hitStepLimit, isTimeout } from "@/lib/agent/run-end";
import { checkWorkList, workListMissing, workListReminder } from "@/lib/agent/work-list-check";
import { saveRunThread } from "@/lib/agent/run-thread";
import { saveShown } from "@/lib/agent/book-card";
import { bookOnScreen } from "@/lib/agent/context/the-book";
import { putNotesOnRunProposals, sendNoteWritten } from "@/lib/proposals/auto-writeup";
import { modelFor } from "@/lib/agent/model";
import { createResearchTools } from "@/lib/agent/tools";
import { morningRunRequest } from "@/lib/agent/system-prompt";
import { openingOf } from "@/lib/agent/engine/engine";
import { listOpenRefusalsForRun, recordOpenRefusalsEvent } from "@/lib/agent/gate-rejections";
import { MODES } from "@/lib/agent/modes";
import { addTokenUsage, emptyTokenUsage } from "@/lib/agent/token-usage";
import { openaiCache } from "@/lib/agent/prompt-cache";
import { buildRunInput } from "@/lib/agent/run-input";
import { seedAccountTriggers } from "@/lib/agent/triggers/seed-account";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { agentWatchDays } from "@/lib/agent/triggers/agent-watch";
import { sendNoViewWatch } from "@/lib/agent/thesis-writer-dispatch";
import {
  isAnalystScheduledToday,
  isTradingDay,
  etWeekdayName,
} from "@/lib/market-hours";

// ─── Agent Watch write-ups (DAV-349) ─────────────────────────────────────────

/** At most this many write-ups a morning per account, oldest Agent Watch first. */
const AGENT_WATCH_WRITEUPS_PER_MORNING = 3;

/**
 * A watched stock with a review clock of its own (an Agent Watch, the stock page's test) and no view yet is
 * sent to the writer as a refresh, which commits its view. A plain watch, with no clock, is never sent.
 */
async function sendAgentWatchWriteups(
  configs: Array<{ id: string; name: string; accountId: string; userId: string; tradingEnvironment: string }>,
): Promise<{ sent: string[]; skipped: string[] }> {
  const analysts = new Map(configs.map((c) => [c.id, c]));
  const rows = await prisma.thesis.findMany({
    where: { status: "WATCHING", direction: null, researchRun: { agentConfigId: { in: [...analysts.keys()] } } },
    select: { id: true, ticker: true, triggers: true, researchRun: { select: { agentConfigId: true } } },
    orderBy: { createdAt: "asc" },
  });
  const sentPerAccount = new Map<string, number>();
  const sent: string[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    const days = agentWatchDays(row.triggers);
    const analyst = analysts.get(row.researchRun.agentConfigId ?? "");
    if (days == null || !analyst) continue;
    if ((sentPerAccount.get(analyst.accountId) ?? 0) >= AGENT_WATCH_WRITEUPS_PER_MORNING) {
      skipped.push(`${row.ticker} (over today's ${AGENT_WATCH_WRITEUPS_PER_MORNING})`);
      continue;
    }
    const res = await sendNoViewWatch({
      thesisId: row.id,
      ticker: row.ticker,
      analyst,
      reason: `Sent to research by the morning job: ${row.ticker} is on the watchlist with a ${days}-day review and no view yet.`,
      dispatchedBy: "agent-watch-writeup",
    });
    if ("notSent" in res) {
      skipped.push(`${row.ticker} (${res.notSent})`);
      continue;
    }
    const { childRunId } = res;
    sentPerAccount.set(analyst.accountId, (sentPerAccount.get(analyst.accountId) ?? 0) + 1);
    sent.push(`${row.ticker} (${analyst.name}, run ${childRunId})`);
  }
  console.log(
    `[morning-research] Agent Watch write-ups: sent ${sent.length}${sent.length ? ` — ${sent.join(", ")}` : ""}` +
      (skipped.length ? `; not sent: ${skipped.join(", ")}` : ""),
  );
  return { sent, skipped };
}

// ─── Inngest function ─────────────────────────────────────────────────────────

export const morningResearch = inngest.createFunction(
  {
    id: "morning-research",
    name: "Morning Research Cron",
    concurrency: { limit: 1 },
    retries: 1,
  },
  [
    { cron: "TZ=America/New_York 0 10 * * 1-5" }, // 10:00 AM ET Mon–Fri, half an hour after the open, so a run reads live prices (auto-adjusts for EDT/EST)
    { event: "app/research.run.manual" },
  ],
  async ({ event, step }) => {
    // Optional: if triggered manually for a specific analyst, only run that one
    const targetConfigId = (event as { data?: { agentConfigId?: string } })
      ?.data?.agentConfigId ?? null;
    // A manual start names its account and runs only that account's analysts; the 10 AM schedule names none.
    const startedFor = (event as { data?: { accountId?: string } })?.data?.accountId ?? null;

    // ── Step 1: Load enabled AgentConfigs (all, or filtered to one) ──────────

    const configs = await step.run("load-agent-configs", async () => {
      return prisma.agentConfig.findMany({
        where: {
          enabled: true,
          ...(targetConfigId ? { id: targetConfigId } : {}),
          ...(startedFor ? { accountId: startedFor } : {}),
        },
      });
    });

    if (configs.length === 0) {
      return { ran: 0, reason: "no-enabled-configs" };
    }

    // ── Per-analyst run-days schedule gate (daily-run cost control) ──────────
    //
    // Each analyst's `runDaysOfWeek` (ISO weekdays 1=Mon..5=Fri) decides which
    // days its morning run executes. Skip any analyst not scheduled for today's
    // Eastern-Time weekday. A null/empty array means "all weekdays" (defensive:
    // legacy rows keep running). Computed via the ET helper, NOT server-local
    // UTC day-of-week. The 5-min trigger cron is untouched, so intraday
    // reactivity still fires every day on off days.
    //
    // An explicit manual run for one analyst (targetConfigId set — the "Run"
    // button / urgent-signal path) bypasses this gate: the user is asking for
    // that analyst NOW, regardless of the day.
    // A market holiday is not a run day for anyone. The weekday schedule
    // below can't know that, so the three analysts ran on Labor Day 2026
    // against Friday's closes (DAV-235). A manual run still goes through.
    if (!targetConfigId && !isTradingDay()) {
      console.log(
        `[morning-research] skipping all analysts: ${etWeekdayName()} is a market holiday`,
      );
      return { ran: 0, reason: "market-holiday" };
    }

    // Every Agent Watch gets its write-up (DAV-349), before any analyst runs so a run's own dispatch meets the in-flight check.
    // Fail-soft: a write-up that can't be sent waits a day; a throw here would cost every analyst's run.
    await step.run("agent-watch-writeups", () =>
      sendAgentWatchWriteups(configs).catch((err) => {
        console.error("[morning-research] Agent Watch write-ups failed (non-fatal):", err);
        return null;
      }),
    );

    const scheduledConfigs = targetConfigId
      ? configs
      : configs.filter((config) => {
          const scheduled = isAnalystScheduledToday(config.runDaysOfWeek);
          if (!scheduled) {
            console.log(
              `[morning-research] skipping ${config.name} (${config.id}): ` +
                `not scheduled for ${etWeekdayName()} ` +
                `(runDaysOfWeek=[${(config.runDaysOfWeek ?? []).join(",")}])`,
            );
          }
          return scheduled;
        });

    if (scheduledConfigs.length === 0) {
      return { ran: 0, reason: "none-scheduled-today" };
    }

    let totalTradesPlaced = 0;

    // ── Step 2: Per-analyst agent run ──────────────────────────────────────

    for (const config of scheduledConfigs) {
      const result = await step.run(`research-${config.id}`, async () => {
        const t0 = Date.now();

        // 2a. Per-analyst per-day idempotency guard.
        //
        // Function-level `concurrency: { limit: 1 }` (above) keeps two
        // morning-cron invocations from running CONCURRENTLY, but doesn't
        // prevent a second invocation from running SEQUENTIALLY after the
        // first completes. The function also subscribes to
        // `app/research.run.manual` events (manual UI runs via
        // /api/research/trigger), which can fire mid-cron
        // OR shortly after — producing a second MORNING_PLAN row for the same
        // analyst the same day.
        //
        // Production incident 2026-05-27: the live analyst (Earnings Drift
        // Trader) got two MORNING_PLAN runs at 12:00:59 + 12:06:58 UTC. Run A
        // deferred MRVL PROMOTED → WATCHING; Run B re-read WATCHING MRVL and
        // bought it live via place_trade. Run B overrode Run A's deliberate
        // defer decision purely because the duplicate fired. Real money on
        // the line; agent discipline lost to infrastructure.
        //
        // The guard: if a MORNING_PLAN run for this analyst started within
        // the last 12 hours and is RUNNING or COMPLETE, skip with a log.
        // FAILED runs are not counted — a failure should be retryable within
        // the same day. 12-hour lookback is timezone-agnostic and covers
        // both the 10 AM ET cron + any earlier manual events; the next
        // legitimate cron fires ~24h later so there's no collision.
        const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
        const lookbackStart = new Date(Date.now() - TWELVE_HOURS_MS);
        const existingToday = await prisma.researchRun.findFirst({
          where: {
            agentConfigId: config.id,
            mode: "MORNING_PLAN",
            startedAt: { gte: lookbackStart },
            status: { in: ["RUNNING", "COMPLETE"] },
          },
          orderBy: { startedAt: "desc" },
          select: { id: true, status: true, startedAt: true },
        });
        if (existingToday) {
          console.log(
            `[morning-research] SKIP ${config.name} (${config.id}): ` +
              `MORNING_PLAN run ${existingToday.id} already ${existingToday.status} ` +
              `(started ${existingToday.startedAt.toISOString()}). ` +
              `Per-analyst daily quota exhausted; duplicate trigger suppressed.`,
          );
          return {
            skipped: true,
            reason: "duplicate_morning_run_suppressed",
            existingRunId: existingToday.id,
            existingStatus: existingToday.status,
            existingStartedAt: existingToday.startedAt.toISOString(),
          };
        }

        // 2b. Check open positions for THIS analyst (not all analysts combined)
        const openCount = await prisma.position.count({
          where: {
            analystId: config.id,
            status: "OPEN",
          },
        });
        // Never skip the run — the agent should always research. A full
        // analyst still reviews its book; it just cannot open a new
        // position, which the prompt states in words and the tools enforce.
        console.log(
          `[morning-research] ${config.name}: ${openCount} of ${config.maxOpenPositions} positions open`,
        );

        // Watchlist = WATCHING theses for this analyst (post-collapse).
        const watchlistSymbols = await getWatchlistSymbols(config.id);

        // Snapshot the analyst's env onto the run so place_trade /
        // get_portfolio_context route to the right Alpaca account.
        const runEnvironment =
          (config.tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER";

        // 2c. Create ResearchRun record (status: RUNNING)
        const run = await prisma.researchRun.create({
          data: {
            userId: config.userId,
            accountId: config.accountId,
            agentConfigId: config.id,
            source: "AGENT",
            status: "RUNNING",
            environment: runEnvironment,
            parameters: {
              sectors: config.sectors,
              tickers: watchlistSymbols,
              triggeredBy: "morning-cron",
              agentMode: true,
              analystName: config.name,
            } as object,
          },
        });

        console.log(`[morning-research] Starting agent run for ${config.name} (config=${config.id}, run=${run.id})`);

        // Resolve per-user Alpaca credentials for this analyst's owner,
        // scoped to the run's environment (PAPER vs LIVE).
        const alpacaCreds =
          (await resolveAlpacaCredentials(config.userId, runEnvironment)) ??
          undefined;

        // An account never seeded (a signup whose seed write failed) gets its
        // standing rules now; a seeded one is left alone (seed-account.ts).
        // Fail-soft: the read-side fallback still protects its holdings.
        try {
          if (await seedAccountTriggers(config.accountId)) console.log(`[morning-research] account=${config.accountId} seeded its standing rules`);
        } catch (err) {
          console.error("[morning-research] seedAccountTriggers failed (non-fatal):", err);
        }

        const runInput = await buildRunInput(config.id, config.userId, alpacaCreds);

        // 2d. Create tools with run context, then enforce the
        // research-run allowlist (Fix #5). The unified route already
        // does this; the cron previously did not, so the Daily Run
        // saw every tool — including record_thesis + manage_watchlist
        // — and could mint new coverage that's Discovery's
        // job. Mirrors the same allowlist-filter pattern in
        // tactical-run.ts.
        const allTools = createResearchTools({
          runId: run.id,
          userId: config.userId,
          accountId: config.accountId,
          analystId: config.id,
          runMode: "MORNING_PLAN",
          watchlist: watchlistSymbols,
          exclusionList: config.exclusionList ?? [],
          sectors: config.sectors ?? [],
          tradeSize: Number(config.tradeSize),
          maxPositionTotal: Number(config.maxPositionTotal),
          maxOpenPositions: config.maxOpenPositions,
          alpacaCreds,
          runEnvironment,
        });
        // The run's scope, the one get_theses reads the book with: the work-list check reads the same.
        const work = { userId: config.userId, runEnvironment, alpacaCreds, accountId: config.accountId, maxOpenPositions: config.maxOpenPositions };
        const allowlist = MODES["research-run"].toolAllowlist;
        const tools = allowlist
          ? Object.fromEntries(
              allowlist
                .map(
                  (name) =>
                    [name, allTools[name as keyof typeof allTools]] as const,
                )
                .filter(([, v]) => v != null),
            )
          : allTools;

        // 2c. The request: the analyst's facts read for it by the engine
        // (lib/agent/context/: the analyst, the market and portfolio, its
        // book as get_theses reads it, the week), its
        // book through the run's own get_theses; the kickoff from the run input.
        const contextRun: Parameters<typeof morningRunRequest>[0] = {
          subject: { kind: "analyst", userId: config.userId, accountId: config.accountId, environment: runEnvironment, analystId: config.id },
          now: new Date(),
          toolset: allTools as ToolSet,
        };
        const request = await morningRunRequest(contextRun, runInput);
        // The book its first message carries, saved for the top of the run's page.
        await saveShown(run.id, await bookOnScreen(contextRun));
        const systemPrompt = request.instructions;

        // 2e. Run the agent (generateText, not streamText — no client to stream to)
        // Use AbortSignal to kill the agent before Vercel's 300s timeout kills the process.
        // Without this, a timeout leaves the run stuck in RUNNING status forever.
        console.log(`[morning-research] Starting generateText for ${config.name} run=${run.id} systemPrompt=${systemPrompt.length}chars`);

        // toolStats aggregator — mirrors the pattern in /api/agent/[mode]/route.ts
        // so a cron run's row says what the agent called, as a UI-started run's
        // does. Without this, toolStats is null on every cron row and we cannot
        // tell from the DB what the agent actually called.
        const toolStats: Record<string, { count: number; totalLatencyMs: number; errors: number }> = {};
        // Token accounting (2026-08-13 cost fix). Per-step usage was logged
        // to console and thrown away while the fleet quietly burned ~1M
        // tokens per analyst per morning. Accumulated across the run's
        // loop, persisted into parameters.tokenUsage so cost
        // is a queryable metric per run. cachedInput tells us whether
        // OpenAI's prompt caching is actually hitting. The counter is the
        // one every agent uses (lib/agent/token-usage.ts).
        const tokenUsage = emptyTokenUsage();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const trackUsage = (usage: any) => {
          addTokenUsage(tokenUsage, usage);
        };
        const failedToolCalls: Array<{ toolName: string; error: string; at: string }> = [];
        let lastStepTimeMs = t0;

        // V2 user prompt (was Fix #4). The legacy V1 string ("Begin your
        // research session. Follow all phases in order.") matched the
        // wording used in interactive /runs/[id] chats and caused the
        // model to treat cron runs like assistant-style conversations,
        // terminating on prose-style questions. The V2 string below makes
        // the lack of a human respondent explicit. V1 path deprecated.
        const userPrompt = request.message;

        try {
          // The loop's time budget, shared by its turns.
          const abortSignal = AbortSignal.timeout((MODES["research-run"].maxDuration - 30) * 1000);
          // One turn of the loop: the first from the kickoff, a second from the work-list message.
          const turn = (said: { prompt: string } | { messages: ModelMessage[] }, call: string, maxSteps: number) => generateText({
            // 2026-05-15 — model + abortSignal now read from MODES["research-run"]
            // instead of hardcoded "gpt-4o" + 240_000ms. The cron path was the
            // last spot still hardcoded; tactical + discovery already used the
            // pattern below. See lib/agent/modes.ts for the gpt-5.5 swap
            // rationale and the Vercel Pro maxDuration:800 upgrade.
            // .chat(): Chat Completions instead of the default Responses API.
            // The 2026-08-17 probe that concluded "tools never cache; the
            // ceiling is server-side" was wrong: its request was not
            // byte-identical. One trigger field carried a random default
            // id that the SDK re-ran on every request, so every request's
            // tool block differed at that point and the cache stopped
            // there (the fixed 14,976 / 17,024 cached tokens per step seen
            // from 09-18). Fixed 2026-10-02 (triggers/schema.ts,
            // triggerInputSchema): the same request cached 71% before and
            // 97% after. Chat Completions is kept; it cached the head
            // further than Responses did in that probe.
            model: modelFor(MODES["research-run"].model, { api: "chat", runId: run.id, call, source: "morning-research", parts: request.parts, agent: request.agent }),
            system: systemPrompt,
            ...said,
            tools,
            providerOptions: {
              openai: {
                // Prompt-cache routing (2026-08-14). First measured morning
                // showed a 6-9% cache hit rate on an agent loop that should
                // re-hit its entire growing prefix every step — near-total
                // routing misses, every step re-billed at list price.
                // prompt_cache_key pins all of a run's requests to the same
                // cache route (OpenAI's documented fix for exactly this
                // shape): its agent's and analyst's, kept 24 hours
                // (openaiCache). Zero behavioral change; effect is measured
                // by parameters.tokenUsage.steps, each step's cached input.
                ...openaiCache(request.agent, config.id),
              },
            },
            // The same refused call three times ends the loop (repeat-refusal.ts). The step cap is the mode's
            // own number; a 30 here cut a run off with a stock still owed (2026-10-30, FTNT).
            stopWhen: [stepCountIs(maxSteps), repeatRefusalGuard.stopWhen],
            // (maxDuration - 30) * 1000 leaves 30s of headroom before Vercel's
            // hard kill so the catch block can persist messages + mark the run
            // COMPLETE/FAILED cleanly.
            abortSignal,
            onStepFinish({ stepNumber, toolCalls: stepTools, toolResults, text: stepText, finishReason, usage }) {
              trackUsage(usage);
              const now = Date.now();
              const elapsed = now - t0;
              const stepLatencyMs = now - lastStepTimeMs;
              lastStepTimeMs = now;
              const ts = new Date().toISOString().slice(11, 23);
              const toolNames = stepTools.map((tc) => tc.toolName).join(", ") || "none";
              const textPreview = stepText?.slice(0, 120)?.replace(/\n/g, " ") || "";
              console.log(
                `[morning-research] ${ts} STEP #${stepNumber} ${config.name} run=${run.id} elapsed=${elapsed}ms tools=[${toolNames}] finish=${finishReason} tokens=${usage?.totalTokens ?? "?"} text="${textPreview}${stepText && stepText.length > 120 ? "..." : ""}"`
              );

              // Aggregate toolStats — attribute step wall time across this
              // step's tool calls, inspect tool results for ok:false errors.
              // Approximate for parallel calls (each credited the full step
              // delta) but directionally correct for the diagnostic.
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const results = (toolResults ?? []) as Array<any>;
              for (const call of stepTools) {
                const bucket = toolStats[call.toolName] ?? { count: 0, totalLatencyMs: 0, errors: 0 };
                bucket.count += 1;
                bucket.totalLatencyMs += stepLatencyMs;
                toolStats[call.toolName] = bucket;
              }
              for (const r of results) {
                // AI SDK v6 tool-result shape: { toolCallId, toolName, output }
                // where `output` is our ToolResult<T> envelope. Legacy `result`
                // field checked defensively.
                // P0-9b: also catch data.success===false and data.status==="FAILED"
                // (a refusal some tools report in their data) — ok===false alone misses both.
                const out = (r?.output ?? r?.result) as {
                  ok?: boolean;
                  error?: string;
                  data?: { success?: boolean; status?: string };
                } | undefined;
                const isFailure =
                  out?.ok === false ||
                  out?.data?.success === false ||
                  out?.data?.status === "FAILED";
                if (out && isFailure) {
                  const bucket = toolStats[r.toolName] ?? { count: 0, totalLatencyMs: 0, errors: 0 };
                  bucket.errors += 1;
                  toolStats[r.toolName] = bucket;
                  if (failedToolCalls.length < 3) {
                    failedToolCalls.push({
                      toolName: r.toolName ?? "unknown",
                      error: String(out.error ?? "").slice(0, 500),
                      at: new Date().toISOString(),
                    });
                  }
                }
              }
            },
          });

          const first = await turn({ prompt: userPrompt }, "Main", MODES["research-run"].maxSteps);
          let steps = first.steps;
          let said: ModelMessage[] = first.response.messages;
          // When the model stops, the runner checks the work list (work-list-check.ts): stocks still
          // owed get one message naming them, once, and the loop goes on with the steps it has left.
          let check = await checkWorkList(run.id, config.id, work);
          const reminder = workListReminder(check, steps, MODES["research-run"].maxSteps);
          if (reminder) {
            const asked: ModelMessage = { role: "user", content: [{ type: "text", text: reminder }] };
            const second = await turn(
              { messages: [{ role: "user", content: userPrompt }, ...said, asked] },
              "Work list",
              MODES["research-run"].maxSteps - steps.length,
            );
            steps = [...steps, ...second.steps];
            said = [...said, asked, ...second.response.messages];
            check = await checkWorkList(run.id, config.id, work);
          }

          const toolCalls = steps.reduce((sum, s) => sum + (s.toolCalls?.length ?? 0), 0);
          const elapsed = Date.now() - t0;
          console.log(`[morning-research] Agent completed for ${config.name}: ${steps.length} steps, ${toolCalls} tool calls, ${elapsed}ms`);
          // Stopped for sending a refused call a third time: the run closes
          // with what it has, FAILED with that reason.
          const stopped = repeatRefusalStop(steps);

          // What is still refused and undone is recorded on the run (no screen
          // shows it yet); no later run is told.
          await recordOpenRefusalsEvent(run.id, await listOpenRefusalsForRun(run.id));

          // Count positions opened by checking DB (the place_trade tool already created them)
          const tradesPlaced = await prisma.tradeDecision.count({
            where: {
              runId: run.id,
              decision: "BUY",
            },
          });

          // How the run ended (lib/agent/run-end.ts): a morning run owes a
          // note or a trade on every stock its work list named. A HOLD with no
          // trades is a complete run; one stopped for a repeated refusal, or
          // that ended with a stock still owed, failed with that reason.
          const ending = endingOf({
            repeatRefusal: stopped,
            hitStepLimit: hitStepLimit(steps, MODES["research-run"].maxSteps),
            missing: workListMissing(check),
          });
          const finalStatus = ending.failed === null ? "COMPLETE" : "FAILED";
          if (await endRun(run.id, ending) && ending.failed !== null) {
            console.warn(`[morning-research] ⚠️ ${config.name} run=${run.id} FAILED (${ending.failed}): ${ending.note.replace(/\.$/, "")}. Steps: ${steps.length}, tool calls: ${toolCalls}.`);
          }
          // Enrich parameters with run metadata + toolStats (non-critical,
          // separate write). toolStats mirrors /api/agent/[mode]/route.ts
          // shape so cron runs and UI runs read the same.
          const totalToolCalls = Object.values(toolStats).reduce((s, b) => s + b.count, 0);
          try {
            const freshRun = await prisma.researchRun.findUnique({ where: { id: run.id }, select: { parameters: true } });
            await prisma.researchRun.update({
              where: { id: run.id },
              data: {
                parameters: {
                  ...((freshRun?.parameters as object) ?? {}),
                  tradesPlaced,
                  agentSteps: steps.length,
                  agentToolCalls: toolCalls,
                  elapsedMs: elapsed,
                  toolStats: {
                    totalToolCalls,
                    durationMs: elapsed,
                    byTool: toolStats,
                    failedToolCalls,
                  },
                  // Cost accounting — model + summed usage across the
                  // run's loop. cachedInput / input = the prompt-cache
                  // hit rate; if it stays ~0, every step re-bills the full
                  // growing context at list price.
                  tokenUsage: {
                    ...tokenUsage,
                    model: MODES["research-run"].model,
                  },
                } as object,
              },
            });
          } catch (err) {
            console.error(`[morning-research] Failed to persist toolStats for ${config.name}:`, err);
          }

          // Thin-run warning (mirrors agent route), surfaced as a log line.
          if (finalStatus === "COMPLETE" && (totalToolCalls < 5 || elapsed < 60_000)) {
            console.warn(
              `[morning-research] ⚠️ THIN RUN ${config.name} run=${run.id} tool_calls=${totalToolCalls} duration_ms=${elapsed}`
            );
          }

          // The conversation for /runs/[id] (run-thread.ts). It opens with the start of the day and the book's card; the blocks the model read are on the Context panel.
          await saveRunThread(
            run.id,
            { opening: [{ role: "user", content: [{ type: "text", text: openingOf(request) }] }], messages: said, steps },
            "morning-research",
          );

          // The run's notes become its proposals' reasons (lib/proposals/auto-writeup.ts).
          try {
            for (const orderId of await putNotesOnRunProposals({ runId: run.id, analystId: config.id, since: run.startedAt })) await sendNoteWritten(orderId);
          } catch (err) {
            console.error(`[morning-research] could not put the notes on ${config.name}'s proposals:`, err instanceof Error ? err.message : err);
          }

          // Per-analyst briefing deprecated (docs/plans/PORTFOLIO_DIGEST.md):
          // continuity now comes from the account-level PortfolioDigest, read
          // by buildRunInput. updateAnalystBriefing no longer called.

          return { tradesPlaced, steps: steps.length, toolCalls, elapsedMs: elapsed };
        } catch (err) {
          const timedOut = isTimeout(err);
          const abortBudgetS = MODES["research-run"].maxDuration - 30;
          const message = timedOut
            ? `Agent timed out after ${abortBudgetS}s (${Math.round((Date.now() - t0) / 1000)}s elapsed). Any theses and trades completed before timeout are preserved.`
            : err instanceof Error ? err.message : String(err);
          console.error(`[morning-research] Agent ${timedOut ? "TIMED OUT" : "FAILED"} for ${config.name}: ${message}`);

          // Check if any theses/trades were placed before the timeout
          const partialTheses = await prisma.thesis.count({ where: { researchRunId: run.id } });
          const partialTrades = await prisma.tradeDecision.count({ where: { runId: run.id, decision: "BUY" } });
          const hasPartialWork = partialTheses > 0 || partialTrades > 0;

          // A run that had answered its whole work list before it timed out or
          // threw completed; one that hadn't ended there (what it saved stays,
          // and the parameters below count it).
          await endRun(run.id, endingOf({ timedOut, error: message, missing: workListMissing(await checkWorkList(run.id, config.id, work)) }));
          // Enrich parameters with error metadata + toolStats (non-critical,
          // separate write). Writing toolStats on the error path is the
          // most valuable case — it's how we diagnose WHY a run failed.
          const totalToolCalls = Object.values(toolStats).reduce((s, b) => s + b.count, 0);
          try {
            const freshRun = await prisma.researchRun.findUnique({ where: { id: run.id }, select: { parameters: true } });
            await prisma.researchRun.update({
              where: { id: run.id },
              data: {
                parameters: {
                  ...((freshRun?.parameters as object) ?? {}),
                  error: message,
                  failedAt: new Date().toISOString(),
                  ...(hasPartialWork ? { partialTheses, partialTrades, timedOut: true } : {}),
                  toolStats: {
                    totalToolCalls,
                    durationMs: Date.now() - t0,
                    byTool: toolStats,
                    failedToolCalls,
                  },
                } as object,
              },
            });
          } catch { /* parameter enrichment is non-critical */ }

          // Per-analyst briefing deprecated (docs/plans/PORTFOLIO_DIGEST.md):
          // the account-level PortfolioDigest replaces it. No briefing write
          // on the error path either.

          return { error: message, partialTheses, partialTrades };
        }
      });

      // Accumulate trades from successful runs
      if (result && typeof result === "object" && "tradesPlaced" in result) {
        totalTradesPlaced += (result as { tradesPlaced: number }).tradesPlaced;
      }
    }

    // A step killed mid-run leaves its run open: the 5-minute job ends it
    // (end-stale-runs.ts).

    return { ran: scheduledConfigs.length, totalTradesPlaced };
  }
);
