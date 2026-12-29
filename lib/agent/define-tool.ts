/**
 * defineTool() — factory for the new tool pipeline.
 *
 * Wraps every tool execute function with:
 *   - Timing + structured logging
 *   - try/catch → ToolResult.ok:false on errors
 *   - Consistent ToolResult envelope (ok, ui, groupId, summary, data, sources)
 *
 * Usage:
 *   export const getStocks = defineTool({
 *     description: "Who reports this week",
 *     schema: z.object({ days: z.number() }),
 *     ui: "tool-ui",
 *     groupId: "research",
 *     execute: async ({ days }, ctx) => {
 *       const data = await fetchCalendar(days);
 *       return { summary: `Reports in the next ${days} days`, data, sources: [] };
 *     },
 *   });
 *
 *   // In the route:
 *   const tools = { get_stocks: getStocks(ctx) };
 */

import { tool, type ModelMessage } from "ai";
import type { z } from "zod";
import type { ToolContext } from "./tool-context";
import type { ToolUI, ToolSource, ToolResult } from "./tool-result";
import {
  detectGateRejection,
  detailFromData,
  recordGateRejection,
  refusedOpLine,
  refusedTriggerOps,
  resolveGateRejections,
  tickerFromArgs,
} from "./gate-rejections";
import type { AgentMode } from "./modes";
import { ownerIsThere, yesGiven, type OwnersAsk } from "./owners-yes";

interface DefineToolOptions<TSchema extends z.ZodTypeAny, TData = unknown> {
  description: string;
  /** The description THIS caller reads, when the tool does a different job for it (write_note: the owner's note in the chat). */
  descriptionFor?: (ctx: ToolContext) => string;
  /** Zod schema for input args */
  schema: TSchema;
  /**
   * The schema to hand THIS caller, when it differs by mode — the way
   * `place_trade` has no size field inside a run (the analyst's rules size
   * every buy) and keeps one in the principal chat. A field that isn't in
   * the schema can't be guessed at: the model never sees it. `execute`
   * still receives `z.infer<TSchema>`; an omitted field is simply absent.
   */
  schemaFor?: (ctx: ToolContext, schema: TSchema) => z.ZodTypeAny;
  /**
   * The fields code already knows for this caller (a trigger run's stock),
   * set before `execute`: schemaFor leaves them out of what the model sees.
   */
  fromRun?: (ctx: ToolContext) => Partial<z.infer<TSchema>> | null;
  /**
   * What the model reads of the result, when it differs from what the
   * screen gets. The full result still streams to the chat and is what a
   * saved run replays (`saveRunThread`); the model gets this. For copy
   * that exists only to render a card — the model never needs it, and it is
   * re-sent on every step that follows. `input` is the call's arguments, so
   * what the model reads can depend on what it asked for. A string is sent
   * as text (a list's lines), anything else as JSON.
   */
  forModel?: (result: ToolResult<TData>, input: z.infer<TSchema> | undefined, ctx: ToolContext) => unknown;
  /** Which UI renderer handles this tool's result */
  ui: ToolUI;
  /** Optional phase key — tools with the same groupId collapse in the UI */
  groupId?: string;
  /**
   * Gate telemetry opt-in (DAV-219). Set to the tool's registered name
   * ("update_thesis", "place_trade", ...) and every REJECTION this tool
   * returns — plus any thrown error, tagged `__exception__` — writes one
   * GateRejection row. Presence of this field is the opt-in: only the
   * write tools that carry gates set it, so read-tool vendor failures
   * never spam the log. The write is awaited but self-swallowing — a
   * telemetry failure can never turn a clean refusal into a crash.
   */
  gateLog?: string;
  /**
   * Produces a human-readable, present-tense gerund label from the args —
   * shown in the tool row and used to derive the group header. A good
   * label reads like a Chain-of-Thought line:
   *   "Reading the Momentum Breakout playbook"
   *   "Checking today's market regime"
   *   "Pulling $NVDA's snapshot"
   * If omitted, the UI falls back to the tool name.
   */
  progressLabel?: (args: z.infer<TSchema>) => string;
  /** If set, this tool is only included when the mode matches */
  modes?: AgentMode[];
  /**
   * The owner's yes (lib/agent/owners-yes.ts): the question to ask him when his setting keeps what this call does
   * for him, or null when it needs no yes. In his chat, the one run he is there to answer in, such a call pauses and
   * asks him (the AI SDK's `needsApproval`); `execute` runs only on his Approve, with `call.ownersYes`. Every other
   * run never asks: the tool's own refusal stands. Impossible calls (a wrong id, an action the stock can't take)
   * are never asked: they get the tool's refusal.
   */
  ownersYes?: (args: z.infer<TSchema>, ctx: ToolContext) => Promise<OwnersAsk | null>;
  execute: (
    args: z.infer<TSchema>,
    ctx: ToolContext,
    /**
     * The conversation so far, as the AI SDK hands it to the call (each result as the model read it), and whether the
     * owner approved this call in his chat (`ownersYes` above).
     */
    call?: { messages?: ModelMessage[]; ownersYes?: boolean },
  ) => Promise<{
    summary: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: any;
    sources?: ToolSource[];
    /**
     * Optional per-call UI override. Defaults to options.ui set on the
     * factory. Use when a single tool returns differently-shaped results
     * that need distinct renderers — e.g. read_knowledge_library emits
     * `generic` for an index listing but `playbook` for a specific
     * archetype entry so the user sees the full spec.
     */
    ui?: ToolUI;
  }>;
}

/** A defineTool call returns a "tool factory" — call it with ctx to get an AI SDK tool. */
export type ToolFactory<TSchema extends z.ZodTypeAny, TData = unknown> = (
  ctx: ToolContext,
) => ReturnType<typeof tool<TSchema, ToolResult<TData>>>;

/** The look a built tool's replies have, or undefined on one made without defineTool. */
export const lookOf = (built: unknown): ToolUI | undefined => (built as { ui?: ToolUI } | undefined)?.ui;

export function defineTool<TSchema extends z.ZodTypeAny, TData = unknown>(
  options: DefineToolOptions<TSchema, TData>,
): ToolFactory<TSchema, TData> {
  return function makeToolInstance(ctx: ToolContext) {
    // Each question this tool asked the owner, by call id, for the page and the saved thread (owners-yes.ts).
    const asks = new Map<string, OwnersAsk>();
    const asksTheOwner = options.ownersYes != null && ownerIsThere(ctx);
    // AI SDK v6 `tool()` narrows the schema generic through Zod v4's
    // `$ZodType` internals, which TS can't unify with our generic
    // `z.ZodTypeAny` parameter at the factory boundary. Runtime behavior
    // is fine; cast is scoped to the tool() call-site only.
    const built = tool<TSchema, ToolResult<TData>>({
      description: options.descriptionFor?.(ctx) ?? options.description,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      inputSchema: (options.schemaFor ? options.schemaFor(ctx, options.schema) : options.schema) as any,
      ...(options.forModel
        ? {
            // A string is sent as text, anything else as JSON. A string in place of the result is an old lookup's note (hideOldLookups).
            toModelOutput: ({ output, input }: { output: ToolResult<TData> | string; input: unknown }) => {
              const value = typeof output === "string" ? output : options.forModel!(output, input as z.infer<TSchema> | undefined, ctx);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              return typeof value === "string" ? { type: "text" as const, value } : { type: "json" as const, value: value as any };
            },
          }
        : {}),
      ...(asksTheOwner
        ? {
            // The SDK's approval: a call the owner's setting keeps for him waits for his Approve or Deny.
            needsApproval: async (given: unknown, { toolCallId }: { toolCallId: string }) => {
              const args = { ...(given as object), ...(options.fromRun?.(ctx) ?? {}) } as z.infer<TSchema>;
              const ask = await options.ownersYes!(args, ctx).catch((err) => {
                console.error(`[tool] ownersYes failed runId=${ctx.runId}:`, err instanceof Error ? err.message : err);
                return null;
              });
              if (ask) asks.set(toolCallId, ask);
              return ask != null;
            },
          }
        : {}),
      execute: async (given, callOptions?: { messages?: ModelMessage[]; toolCallId?: string }): Promise<ToolResult<TData>> => {
        const t0 = Date.now();
        const args = { ...given, ...(options.fromRun?.(ctx) ?? {}) };
        const resolvedGroupId = options.groupId
          ? ctx.groupId(options.groupId)
          : undefined;
        const label = options.description.slice(0, 40);

        console.log(`[tool] START "${label}" runId=${ctx.runId}`);

        // Compute the human progress label from args once. Wrapped in
        // try/catch so a malformed label builder can never break the tool.
        let progressLabel: string | undefined;
        if (options.progressLabel) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            progressLabel = options.progressLabel(args as any);
          } catch {
            progressLabel = undefined;
          }
        }

        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const result = await options.execute(args as any, ctx, {
            messages: callOptions?.messages,
            // Only a call that asked runs on his yes, and only when the SDK's messages carry his Approve.
            ownersYes: asksTheOwner && yesGiven(callOptions?.messages, callOptions?.toolCallId),
          });
          const elapsed = Date.now() - t0;
          console.log(`[tool] END "${label}" ${elapsed}ms runId=${ctx.runId}`);

          // DAV-219 — one row per refusal, detected from the envelope so no
          // gate needs its own wiring. recordGateRejection never throws.
          if (options.gateLog && !ctx.dryRun) {
            const rejection = detectGateRejection(result.data);
            if (rejection) {
              await recordGateRejection({
                tool: options.gateLog,
                gateCode: rejection.gateCode,
                summary: result.summary,
                detail: detailFromData(result.data),
                args,
                ctx,
              });
            } else {
              // A landed call answers every open refusal of this tool on the
              // same stock or thesis — this run's or an earlier one's. That
              // is the only way a refusal closes: no phrase, no flag.
              await resolveGateRejections({
                tool: options.gateLog,
                args,
                summary: result.summary,
                ctx,
              });
              // Trigger edits refused beside ones that landed: each is recorded as its own refusal, after
              // the landed call answered the earlier ones (expert review 4.1).
              const ticker = tickerFromArgs(args, result.summary);
              for (const op of refusedTriggerOps(result.data)) {
                await recordGateRejection({
                  tool: options.gateLog,
                  gateCode: "trigger_op_refused",
                  summary: `${ticker ? `$${ticker}: ` : ""}${refusedOpLine(op)}`,
                  detail: op.reason || null,
                  args,
                  ctx,
                });
              }
            }
          }

          return {
            ok: true as const,
            ui: result.ui ?? options.ui,
            ...(resolvedGroupId !== undefined ? { groupId: resolvedGroupId } : {}),
            ...(progressLabel !== undefined ? { progressLabel } : {}),
            summary: result.summary,
            data: result.data,
            sources: result.sources ?? [],
            at: new Date().toISOString(),
          };
        } catch (err) {
          const elapsed = Date.now() - t0;
          const msg = err instanceof Error ? err.message : "Tool failed";
          console.error(
            `[tool] FAILED "${label}" ${elapsed}ms runId=${ctx.runId}:`,
            msg,
          );
          // DAV-219 — a crash is not a gate, but "the agent gave up because
          // the tool threw" belongs in the same ledger, distinguishable by
          // the __exception__ tag.
          if (options.gateLog && !ctx.dryRun) {
            await recordGateRejection({
              tool: options.gateLog,
              gateCode: "__exception__",
              summary: msg,
              args,
              ctx,
            });
          }
          return {
            ok: false as const,
            error: msg,
            retryable: false,
            sources: [],
          };
        }
      },
    });
    // Its look, for the MCP server, which says before any call that a tool's reply is drawn (lib/mcp/server.ts).
    Object.assign(built, { ui: options.ui });
    // What code fills for this caller, so a replay grades a call as the tool receives it (scripts/hero-case.ts).
    if (options.fromRun) Object.assign(built, { fromRun: () => options.fromRun!(ctx) });
    // The question each of its calls asked the owner, for the page and the saved thread (owners-yes.ts, `asksOf`).
    if (asksTheOwner) Object.assign(built, { ownersAsk: (toolCallId: string) => asks.get(toolCallId) });
    return built;
  };
}
