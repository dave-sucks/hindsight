/**
 * A new analyst, or a change to one, from an outside app. The app's model drafts it with the builder's and the editor's
 * own suggest_config; the panel Hindsight draws in the chat shows it; and only the owner's click there saves it. The
 * draft goes to the panel sealed, where the model isn't shown it, and the save takes nothing but that, once.
 */
import { randomUUID } from "node:crypto";
import { tool, type Tool } from "ai";
import { z } from "zod";
import { fromJsonSchema, type CallToolResult, type McpServer } from "@modelcontextprotocol/server";
import { toApplyInput, toCreateInput } from "@/components/analysts/builder-config";
import type { AgentConfigData } from "@/components/domain/agent-config-card";
import { analystToChange, changeAnalyst, createAnalyst } from "@/lib/analyst-save";
import type { MadeCall } from "@/lib/agent/engine/types";
import type { ToolResult } from "@/lib/agent/tool-result";
import { namesThisAnalyst } from "@/lib/agent/tools/dispatch-thesis-research";
import { builderConfigSchema, namedEditorConfigSchema, suggestConfigFor } from "@/lib/agent/tools/suggest-config";
import { prisma } from "@/lib/prisma";
import { RESULT_KEY, SAVE_ANALYST, type SaveAnalystInput, type ViewPayload } from "@/mcp-views/contract";
import { hindsightOrigin, viewResource } from "@/mcp-views/resource";
import type { McpCaller } from "./context";
import { openRun, saveCall } from "./day-run";
import { sealer } from "./seal";

/** What the panel's click saves: the draft as the model made it, for a new analyst or the one it changes. */
interface Draft {
  /** The call that made it, so it is saved once. */
  id: string;
  analystId: string | null;
  config: AgentConfigData;
}

/** A draft left on the panel this long has to be asked for again. */
const DAY = 24 * 60 * 60;
const drafts = (caller: McpCaller) => sealer<Draft>("mcp analyst draft", caller, DAY);

const refused = (error: string): ToolResult => ({ ok: false, error, retryable: false, sources: [] });

/** The account's analyst by its name or id, as dispatch_thesis_research reads one. */
async function analystNamed({ accountId }: Pick<McpCaller, "accountId">, asked: string): Promise<{ id: string; name: string } | { error: string }> {
  const all = await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  const named = all.filter((a) => namesThisAnalyst(a, asked));
  if (named.length === 1) return named[0];
  if (named.length > 1) return { error: `${named.length} analysts are named ${asked}. Send it again with one's id in analyst_id: ${named.map((a) => a.id).join(", ")}.` };
  return { error: `No analyst is named ${asked}. The analysts: ${all.map((a) => a.name).join(", ") || "none yet"}.` };
}

/** The two drafts an app's model can make: the builder's suggest_config, and the editor's with the analyst named. Their words, fields and reply to a model are those tools' own; the panel gets the same draft under its look. */
export function analystTools(caller: Pick<McpCaller, "accountId">) {
  const draft = (config: unknown): ToolResult => ({ ok: true, ui: "config-preview", summary: (config as AgentConfigData).name, data: config, sources: [] });
  const toModelOutput = ({ output }: { output: ToolResult }) => (output.ok ? { type: "json" as const, value: output.data as never } : { type: "error-text" as const, value: output.error });
  const look = { ui: "config-preview" as const };
  const builder = suggestConfigFor("builder") as Tool;
  const editor = suggestConfigFor("editor") as Tool;
  return {
    suggest_new_analyst: Object.assign(
      tool<z.infer<typeof builderConfigSchema>, ToolResult>({ description: builder.description, inputSchema: builderConfigSchema, toModelOutput, execute: async (input, options) => draft(await builder.execute!(input, options)) }),
      look,
    ),
    suggest_analyst_change: Object.assign(
      tool<z.infer<typeof namedEditorConfigSchema>, ToolResult>({
        description: editor.description,
        inputSchema: namedEditorConfigSchema,
        toModelOutput,
        execute: async ({ analyst_id, ...input }, options) => {
          const analyst = await analystNamed(caller, analyst_id);
          return "error" in analyst ? refused(analyst.error) : draft(await editor.execute!(input, options));
        },
      }),
      look,
    ),
  };
}

/** What a draft's reply carries besides the draft: for the panel, the analyst as it is and the sealed draft; for the model, that nothing is saved and where the owner saves it. Null for any other reply. */
export async function draftReply(caller: McpCaller, made: MadeCall): Promise<{ payload: Partial<ViewPayload>; next: string } | null> {
  const result = made.output as ToolResult;
  if (!result.ok || result.ui !== "config-preview") return null;
  const asked = made.tool === "suggest_analyst_change" ? await analystNamed(caller, (made.input as { analyst_id: string }).analyst_id) : null;
  if (asked && "error" in asked) return null;
  const [now, sealed] = await Promise.all([
    asked ? analystToChange(caller.accountId, asked.id) : null,
    // Where the panel isn't built there is no click to seal it for.
    viewResource() ? drafts(caller)?.seal({ id: made.toolCallId, analystId: asked?.id ?? null, config: result.data as AgentConfigData }) : undefined,
  ]);
  const there = `${asked ? "make the change" : "create the analyst"} in Hindsight: ${hindsightOrigin()}/analysts/${asked ? `${asked.id}/edit` : "new"}`;
  const next = sealed
    ? `Nothing is saved yet. The owner reads this on Hindsight's panel in the chat and saves it there with ${asked ? "Apply changes" : "Create analyst"}. If the chat shows no panel, tell them the draft in words, and that they ${there}`
    : `Nothing is saved. Tell the owner the draft in words, and that they ${there}`;
  return { payload: { ...now, sealed }, next };
}

/** Save a draft the owner clicked, with the app's own Create or Apply (lib/analyst-save.ts). */
async function saveDraft(caller: McpCaller, runId: string, { id, analystId, config }: Draft, leftOut: string[]): Promise<ToolResult> {
  // One row per draft, made before the save, so a second click, even at the same moment, makes none.
  const once = { id: `saved-${id}`, runId, type: "analyst_saved", title: config.name };
  if ((await prisma.runEvent.createMany({ data: [once], skipDuplicates: true })).count === 0) return refused("This draft was already saved.");
  try {
    const kept = Object.fromEntries(Object.entries(config).filter(([field]) => !leftOut.includes(field))) as unknown as AgentConfigData;
    const saved = analystId ?? (await createAnalyst(caller, toCreateInput(config))).id;
    if (analystId) await changeAnalyst(caller, analystId, toApplyInput(kept));
    const summary = analystId ? `Changes to "${config.name}" applied.` : `Analyst "${config.name}" created.`;
    return { ok: true, ui: "tool-ui", progressLabel: analystId ? "Changing an analyst" : "Creating an analyst", summary, data: { analyst_id: saved, items: [{ kind: "generic", text: summary, link: { href: `/analysts/${saved}`, label: "Open the analyst" } }] }, sources: [] };
  } catch (err) {
    await prisma.runEvent.delete({ where: { id: once.id } });
    return refused(err instanceof Error ? err.message : String(err));
  }
}

const SAVE_INPUT = z.object({ sealed: z.string(), left_out: z.array(z.string()).optional() }) satisfies z.ZodType<SaveAnalystInput>;

/** Put the click on a server: a tool for the panel alone, which an app keeps from its model. One that shows it anyway gives the model nothing: it was never shown a sealed draft. */
export function offerSave(server: McpServer, caller: McpCaller, runId: string): void {
  server.registerTool(
    SAVE_ANALYST,
    {
      title: "Save the analyst the owner clicked",
      description: "Hindsight's own panel calls this when the owner clicks Create or Apply on a draft. It takes only what the panel was given, so a call from a model saves nothing.",
      inputSchema: fromJsonSchema<SaveAnalystInput>(z.toJSONSchema(SAVE_INPUT) as Parameters<typeof fromJsonSchema>[0]),
      annotations: { readOnlyHint: false, destructiveHint: true },
      _meta: { ui: { visibility: ["app"] } },
    },
    async ({ sealed, left_out = [] }): Promise<CallToolResult> => {
      const draft = (await drafts(caller)?.open(sealed)) ?? null;
      await openRun(runId, caller);
      const output = draft ? await saveDraft(caller, runId, draft, left_out) : refused("This draft can't be saved: it is more than a day old, or isn't the one Hindsight sent. Ask for it again.");
      const text = output.ok ? output.summary : output.error;
      // The run keeps what was saved, never the sealed draft.
      const input = draft ? { analyst: draft.config.name, ...(left_out.length ? { left_out } : {}) } : {};
      await saveCall(runId, { toolCallId: randomUUID(), tool: SAVE_ANALYST, input, output, forModel: { type: "text", value: text }, at: new Date().toISOString() });
      return { content: [{ type: "text", text }], isError: !output.ok, _meta: { [RESULT_KEY]: { tool: SAVE_ANALYST, result: output } satisfies ViewPayload } };
    },
  );
}
