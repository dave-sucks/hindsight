/**
 * A new analyst, or a change to one, from an outside app. The app's model drafts it with the builder's and the editor's
 * own suggest_config; the panel Hindsight draws in the chat shows it; and only the owner's click there saves it. The
 * draft goes to the panel sealed, and the save takes nothing but that, once.
 */
import { randomUUID } from "node:crypto";
import { tool, type Tool } from "ai";
import { z } from "zod";
import { fromJsonSchema, type CallToolResult, type McpServer } from "@modelcontextprotocol/server";
import { changesOnly, splitDraft, toApplyInput, toCreateInput, type DraftedChange } from "@/components/analysts/builder-config";
import type { AgentConfigData } from "@/components/domain/agent-config-card";
import { analystToChange, changeAnalyst, createAnalyst } from "@/lib/analyst-save";
import type { MadeCall } from "@/lib/agent/engine/types";
import type { ToolResult } from "@/lib/agent/tool-result";
import { namesThisAnalyst } from "@/lib/agent/tools/dispatch-thesis-research";
import { builderConfigSchema, namedEditorConfigSchema, suggestConfigFor } from "@/lib/agent/tools/suggest-config";
import { prisma } from "@/lib/prisma";
import { RESULT_KEY, SAVE_ANALYST, type SaveAnalystInput, type ViewPayload } from "@/mcp-views/contract";
import { hindsightOrigin } from "@/mcp-views/resource";
import type { McpCaller } from "./context";
import { openRun, saveCall } from "./day-run";
import { sealer } from "./seal";

/** What the panel's click saves: a new analyst as the model drafted it, or only the fields a change changes. */
interface Draft {
  /** The call that made it, so it is saved once. */
  id: string;
  analystId: string | null;
  name: string;
  config: Partial<AgentConfigData>;
}

/** A draft left on the panel this long has to be asked for again. */
const DAY = 24 * 60 * 60;
const drafts = (caller: McpCaller) => sealer<Draft>("mcp analyst draft", caller, DAY);

const refused = (error: string): ToolResult => ({ ok: false, error, retryable: false, sources: [] });

/** The account's analyst by its name or id, as dispatch_thesis_research reads one. */
async function analystNamed({ accountId }: Pick<McpCaller, "accountId">, asked: string): Promise<{ id: string; name: string; tradingEnvironment: string } | { error: string }> {
  const all = await prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true, tradingEnvironment: true }, orderBy: { createdAt: "asc" } });
  const named = all.filter((a) => namesThisAnalyst(a, asked));
  if (named.length === 1) return named[0];
  if (named.length > 1) return { error: `${named.length} analysts are named ${asked}. Send it again with one's id in analyst_id: ${named.map((a) => a.id).join(", ")}.` };
  return { error: `No analyst is named ${asked}. The analysts: ${all.map((a) => a.name).join(", ") || "none yet"}.` };
}

const bookOf = (book: string) => (book === "LIVE" ? "Live" : "Paper");

/** Why this connection can't change an analyst, or null: the owner picked the account it may change (Settings → Connections). */
function otherAccount(caller: Pick<McpCaller, "environment">, { name, tradingEnvironment }: { name: string; tradingEnvironment: string }): string | null {
  const [theirs, ours] = [bookOf(tradingEnvironment), bookOf(caller.environment)];
  return theirs === ours ? null : `${name} trades the ${theirs} account, and this app may only change the ${ours} one, so nothing was changed. To change ${name} from here, the owner sets this app's account to ${theirs} in Hindsight, under Settings → Connections.`;
}

// What our own builder and editor are told in their instructions, which an app's model hasn't read.
const DRAFT_FROM = "Draft it from what get_analysts, get_playbooks and read_knowledge_library (topic archetype) say. Nothing is saved until the owner clicks Create on the draft; to change a value in it, they ask you for another.";
const CHANGE_FROM = "Read the analyst in full first (get_analysts with its name). Send its strategy back exactly as it reads there, word for word, unless the owner asked to change it. Nothing is saved until the owner clicks Apply on the draft.";

/** The two drafts an app's model can make: the builder's suggest_config, and the editor's with the analyst named. Their fields and reply to a model are those tools' own; the panel gets the same draft under its look, a change beside the analyst as it is. */
export function analystTools(caller: Pick<McpCaller, "accountId" | "environment">) {
  const draft = (config: unknown): ToolResult => ({ ok: true, ui: "config-preview", summary: (config as AgentConfigData).name, data: config, sources: [] });
  const toModelOutput = ({ output }: { output: ToolResult }) => (output.ok ? { type: "json" as const, value: splitDraft(output.data as DraftedChange).config as never } : { type: "error-text" as const, value: output.error });
  const look = { ui: "config-preview" as const };
  const builder = suggestConfigFor("builder") as Tool;
  const editor = suggestConfigFor("editor") as Tool;
  return {
    suggest_new_analyst: Object.assign(
      tool<z.infer<typeof builderConfigSchema>, ToolResult>({ description: `${builder.description} ${DRAFT_FROM}`, inputSchema: builderConfigSchema, toModelOutput, execute: async (input, options) => draft(await builder.execute!(input, options)) }),
      look,
    ),
    suggest_analyst_change: Object.assign(
      tool<z.infer<typeof namedEditorConfigSchema>, ToolResult>({
        description: `${editor.description} ${CHANGE_FROM}`,
        inputSchema: namedEditorConfigSchema,
        toModelOutput,
        execute: async ({ analyst_id, ...input }, options) => {
          const analyst = await analystNamed(caller, analyst_id);
          if ("error" in analyst) return refused(analyst.error);
          const other = otherAccount(caller, analyst);
          if (other) return refused(other);
          const [config, now] = await Promise.all([editor.execute!(input, options), analystToChange(caller.accountId, analyst.id)]);
          return { ...draft({ ...(config as AgentConfigData), ...now }), summary: `A change to ${analyst.name}, which trades the ${bookOf(analyst.tradingEnvironment)} account.` };
        },
      }),
      look,
    ),
  };
}

/** Create puts every new analyst on Paper, so an app connected to Live says so. */
const startsOnPaper = (caller: McpCaller) => (caller.environment === "LIVE" ? "A new analyst starts on the Paper account, though this app is connected to Live." : null);

/** What a draft's reply carries besides the draft: for the panel, the sealed draft; for the model, that nothing is saved and where the owner saves it. Null for any other reply. `clickable`: the app draws the panel, whose click can save. */
export async function draftReply(caller: McpCaller, made: MadeCall, clickable: boolean): Promise<{ sealed?: string; next: string } | null> {
  const result = made.output as ToolResult;
  if (!result.ok || result.ui !== "config-preview") return null;
  const asked = made.tool === "suggest_analyst_change" ? await analystNamed(caller, (made.input as { analyst_id: string }).analyst_id) : null;
  if (asked && "error" in asked) return null;
  const { config, currentConfig, heldOrWatched = [] } = splitDraft(result.data as DraftedChange);
  const saves = currentConfig ? changesOnly(currentConfig, config, heldOrWatched) : config;
  if (!Object.keys(saves).length) return { next: `${result.summary} It changes nothing: every field is as the analyst has it now.` };
  const sealed = clickable ? await drafts(caller)?.seal({ id: made.toolCallId, analystId: asked?.id ?? null, name: config.name, config: saves }) : undefined;
  const there = `${asked ? "make the change" : "create the analyst"} in Hindsight: ${hindsightOrigin()}/analysts/${asked ? `${asked.id}/edit` : "new"}`;
  const next = sealed
    ? `Nothing is saved yet. The owner reads this on Hindsight's panel in the chat and saves it there with ${asked ? "Apply changes" : "Create analyst"}. If the chat shows no panel, tell them the draft in words, and that they ${there}`
    : `Nothing is saved. Tell the owner the draft in words, and that they ${there}`;
  return { sealed, next: asked ? `${result.summary} ${next}` : [next, startsOnPaper(caller)].filter(Boolean).join(" ") };
}

/** Save a draft the owner clicked, with the app's own Create or Apply (lib/analyst-save.ts). */
async function saveDraft(caller: McpCaller, runId: string, { id, analystId, name, config }: Draft, leftOut: string[]): Promise<ToolResult> {
  // Read again: the analyst may have moved to the other account since the draft.
  const analyst = analystId ? await prisma.agentConfig.findFirst({ where: { id: analystId, accountId: caller.accountId }, select: { name: true, tradingEnvironment: true } }) : null;
  const other = analyst && otherAccount(caller, analyst);
  if (other) return refused(other);
  // One row per draft, made before the save, so a second click, even at the same moment, makes none.
  const once = { id: `saved-${id}`, runId, type: "analyst_saved", title: name };
  if ((await prisma.runEvent.createMany({ data: [once], skipDuplicates: true })).count === 0) return refused("This draft was already used: check the analyst in Hindsight, and draft again if it isn't saved.");
  try {
    const kept = Object.fromEntries(Object.entries(config).filter(([field]) => !leftOut.includes(field))) as unknown as AgentConfigData;
    const saved = analystId ?? (await createAnalyst(caller, toCreateInput(config as AgentConfigData))).id;
    if (analystId) await changeAnalyst(caller, analystId, toApplyInput(kept));
    const summary = analystId ? `Changes to "${name}" applied.` : [`Analyst "${name}" created.`, startsOnPaper(caller)].filter(Boolean).join(" ");
    return { ok: true, ui: "tool-ui", progressLabel: analystId ? "Changing an analyst" : "Creating an analyst", summary, data: { analyst_id: saved, items: [{ kind: "generic", text: summary, link: { href: `/analysts/${saved}`, label: "Open the analyst" } }] }, sources: [] };
  } catch (err) {
    await prisma.runEvent.delete({ where: { id: once.id } });
    return refused(err instanceof Error ? err.message : String(err));
  }
}

const SAVE_INPUT = z.object({ sealed: z.string(), left_out: z.array(z.string()).optional() }) satisfies z.ZodType<SaveAnalystInput>;

/** Put the click on a server: a tool for the panel alone. It needs the sealed draft, which only the panel is given; an app the owner let change things is trusted not to hand that to its model. */
export function offerSave(server: McpServer, caller: McpCaller, runId: string): void {
  server.registerTool(
    SAVE_ANALYST,
    {
      title: "Save the analyst the owner clicked",
      description: "Hindsight's own panel calls this when the owner clicks Create or Apply on a draft. It needs the sealed draft, which only that panel is given. It is not for a model to call.",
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
      const input = draft ? { analyst: draft.name, ...(left_out.length ? { left_out } : {}) } : {};
      await saveCall(runId, { toolCallId: randomUUID(), tool: SAVE_ANALYST, input, output, forModel: { type: "text", value: text }, at: new Date().toISOString() });
      return { content: [{ type: "text", text }], isError: !output.ok, _meta: { [RESULT_KEY]: { tool: SAVE_ANALYST, result: output } satisfies ViewPayload } };
    },
  );
}
