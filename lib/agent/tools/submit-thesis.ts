/**
 * submit_thesis for an outside app that wrote the thesis itself (ChatGPT or Claude over MCP, lib/mcp/context.ts): the
 * Writer's own save, with the stock and the analyst named in the call because no run names them. The fields, checks,
 * refusals and triggers are the Writer's (thesisSave, lib/agent/run-thesis-writer.ts); nothing is checked here but
 * that the analyst is on the account, and on the one the app is connected to.
 */
import { z } from "zod";
import { asSchema, type ToolSet } from "ai";
import { prisma } from "@/lib/prisma";
import { defineTool } from "@/lib/agent/define-tool";
import { runTool } from "@/lib/agent/engine/calls";
import { getOrCreateManualRun } from "@/lib/agent/manual-run-anchor";
import { buildWriterToolCtx, loadExistingThesis, loadWriterAnalyst, thesisSave, writeForTwin, writerReadOf, type RunThesisWriterArgs } from "@/lib/agent/run-thesis-writer";
import { FIX_THESE_FIELDS, heldDecisionSchema, thesisDecisionSchema } from "@/lib/agent/thesis-research/decision";
import type { ToolContext } from "@/lib/agent/tool-context";
import { onTheOtherAccount } from "@/lib/agent/analyst-scope";
import { HAND_FIELDS } from "@/lib/agent/tools/update-thesis";
import { createResearchTools } from "@/lib/agent/tools";

/** What the save answers, before it is this tool's reply (makeSubmitThesisTool). */
type SaveReply =
  | { accepted: false; errors: string[]; instruction: string }
  | { accepted: true; saved_without?: string[]; kpis_dropped?: string; stock_now?: string };

type FieldIssue = { path: PropertyKey[]; message: string };

const notSaved = (ticker: string, errors: string[], instruction: string) => ({
  summary: `$${ticker}'s thesis was not saved.`,
  data: { status: "FAILED" as const, ticker, note: [...errors, instruction].join("\n"), items: [{ kind: "generic" as const, text: errors.join(" ") }] },
  sources: [],
  ui: "tool-ui" as const,
});

export const submitThesis = defineTool({
  description:
    "Saves a whole thesis you wrote yourself on a stock, for one analyst: new research on a stock it doesn't cover, or a rewrite of the thesis it has, watched or held. " +
    "To have Hindsight's Writer research it instead, use dispatch_thesis_research. Read the stock (get_stocks, detail full) and the analyst's playbooks (get_playbooks) first. " +
    "If the reply names problems, nothing was saved: fix those fields and call it again with the whole thesis. " +
    "The save writes the playbook's triggers, priced from the chart, and the reply lists the stock's triggers as saved: tailor them with edit_triggers.",
  schema: heldDecisionSchema.extend({
    ticker: z.string().describe("The stock."),
    analyst_id: z.string().describe("The analyst the thesis is for, by its id (get_analysts)."),
    // One tool does the watch's save and the holding's, so the field says what it does on each.
    setup_id: heldDecisionSchema.shape.setup_id.describe(`On a stock we don't hold: ${thesisDecisionSchema.shape.setup_id.unwrap().description} On a stock we hold: ${heldDecisionSchema.shape.setup_id.description}`),
  }),
  ui: "thesis-card" as const,
  // The save's own words, as the Writer reads them, less its line on ending a run.
  forModel: (result) => {
    if (!result.ok) return { error: result.error };
    const d = result.data as { note?: string };
    return [result.summary, d.note].filter(Boolean).join("\n\n");
  },
  progressLabel: (args) => `Saving the thesis on $${args.ticker?.toUpperCase() ?? "the stock"}`,
  execute: async ({ ticker, analyst_id, ...decision }, ctx) => {
    const T = ticker.trim().toUpperCase().replace(/^\$/, "");
    const onAccount = await prisma.agentConfig.findFirst({ where: { id: analyst_id, accountId: ctx.accountId }, select: { id: true } });
    const analyst = onAccount ? await loadWriterAnalyst(onAccount.id) : null;
    if (!analyst) return notSaved(T, [`No analyst ${analyst_id} on this account.`], "Name the analyst the thesis is for by its id (get_analysts).");

    // The analyst's live thesis is rewritten; with none it is new research, linked to its last one, as a stock sent to the Writer is.
    const its = { ticker: T, researchRun: { agentConfigId: analyst.id } };
    const live = await prisma.thesis.findFirst({ where: { ...its, status: { in: ["HOLDING", "WATCHING", "PROMOTED"] } }, orderBy: { createdAt: "desc" }, select: { id: true } });
    const last = live ? null : await prisma.thesis.findFirst({ where: { ...its, status: { in: ["PASSED", "RETIRED"] } }, orderBy: { createdAt: "desc" }, select: { id: true } });
    const elsewhere = await onTheOtherAccount(ctx, analyst.id, live?.id);
    if (elsewhere) return notSaved(T, [elsewhere], "Until then, write it for an analyst on this app's own account (get_analysts).");
    const app = ctx.fromApp?.name ?? "the chat";
    const args: RunThesisWriterArgs = {
      childRunId: ctx.runId,
      analystId: analyst.id,
      ticker: T,
      mode: live ? "refresh" : "mint",
      existingThesisId: live?.id ?? null,
      parentThesisId: last?.id ?? null,
      reason: `Written in ${app}.`,
      writtenIn: app,
    };
    const thesisRunId = await getOrCreateManualRun({ analystId: analyst.id, userId: analyst.userId, accountId: analyst.accountId });
    const saveCtx: ToolContext = { ...(await buildWriterToolCtx(args, analyst)), fromApp: ctx.fromApp, runEnvironment: ctx.runEnvironment, thesisRunId };
    const [existing, read] = await Promise.all([
      live ? loadExistingThesis(live.id) : null,
      runTool("submit_thesis", createResearchTools(saveCtx) as ToolSet, { toolCallId: "submit-thesis-read", tool: "get_stocks", input: { tickers: [T], detail: "full" } }),
    ]);
    const save = await thesisSave({ args, analyst, existing, pull: writerReadOf([read], T), ctx: saveCtx });

    // The fields by the save's own schema: this analyst's playbooks, and a held stock's.
    const fits = await asSchema(save.tool.inputSchema).validate?.(decision);
    if (fits && !fits.success) {
      const issues = (fits.error as { issues?: FieldIssue[] }).issues ?? (fits.error.cause as { issues?: FieldIssue[] } | undefined)?.issues;
      return notSaved(T, issues?.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [fits.error.message], FIX_THESE_FIELDS);
    }
    const said = (await save.tool.execute!((fits ? fits.value : decision) as never, { toolCallId: "submit-thesis", messages: [] })) as SaveReply;
    if (!said.accepted) {
      const moves = existing?.setupId && decision.setup_id && decision.setup_id !== existing.setupId;
      return notSaved(T, said.errors, moves ? `${said.instruction} Leave setup_id out to keep the stock on the playbook it has.` : said.instruction);
    }

    const { saved } = save.done();
    const without = said.saved_without?.length ? `Saved without these, each noted on the stock:\n${said.saved_without.join("\n")}` : null;
    const written = (saved?.lastSave?.output as { data?: Record<string, unknown> } | undefined)?.data;
    // Each field that is now different, by the name the app sent it as: a hand edit it wrote over is one of them.
    const changed = (written?.changed_fields as string[] | undefined)?.flatMap((column) => HAND_FIELDS.filter(([, c]) => c === column).map(([field]) => field)) ?? [];
    // Only a thesis this call created: a pass on a stock already passed is a line on that pass.
    const twin = !live && saved?.thesisId && saved.thesisId !== last?.id ? await writeForTwin(args, saved.thesisId, thesisRunId) : null;
    const rewrote = live ? `Changed: ${changed.length ? changed.join(", ") : "none of its fields"}.` : null;
    const direction = saved?.decision.direction;
    // A rewrite's reply carries its card; a new thesis's is made of what was saved.
    const card = written?.card ?? { thesis_id: saved?.thesisId, ticker: T, direction: direction === "PASS" ? null : direction, status: written?.status, reasoning_summary: saved?.decision.rationale };
    return {
      summary: `$${T}'s thesis is saved for ${analyst.name}.`,
      data: { ...written, card, ticker: T, thesis_id: saved?.thesisId ?? null, note: [rewrote, without, said.kpis_dropped, said.stock_now, twin].filter(Boolean).join("\n\n") },
      sources: [],
    };
  },
});
