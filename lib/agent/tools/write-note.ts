/**
 * write_note — a note on a stock, one tool for every agent. In a run it is the
 * analyst's note and the review's verdict, saved through `saveThesis`
 * (update-thesis.ts): after a trade the run proposed, it is the proposal's
 * reason (lib/proposals/auto-writeup.ts). In the chat it is the owner's
 * note (docs/plans/AGENT_CONTEXT.md §3.1). DOCU 2026-09-30: why the starter was small and what would change
 * their mind were settled in an unscoped chat and reached nobody. Works
 * unscoped once the stock or analyst is checked as this user's. Information
 * only: trades nothing, changes no plan.
 *
 * On one stock it is a NOTE line in the stock's Activity. To several stocks,
 * one analyst or the whole account it is one shared note, written
 * once and read by every stock it covers (lib/agent/shared-notes.ts).
 */
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import type { ToolContext } from "@/lib/agent/tool-context";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { writeNote, NOTE_CHARS } from "@/lib/agent/notes";
import { saveThesis } from "@/lib/agent/tools/update-thesis";
import { withTriggersNow, withoutCard } from "@/lib/agent/tools/thesis-reply";
import { thesisFields, VERDICTS } from "@/lib/agent/tools/thesis-fields";
import { reviewProblem } from "@/lib/agent/thesis-review";
import { onTheOtherAccount } from "@/lib/agent/analyst-scope";
import { getLiveQuote } from "@/lib/market-data/live-quote";
import { SHARED_NOTE_CHARS, type NoteAudience } from "@/lib/agent/shared-notes";
import { writeSharedNote } from "@/lib/agent/shared-notes.server";
import { withReplyLines } from "@/lib/agent/reply-lines";

const LIVE = ["HOLDING", "WATCHING", "PROMOTED"] as const;

/** The end of a New York day, from YYYY-MM-DD; null for anything else. */
function endOfDay(day: string | undefined): Date | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day.trim())) return null;
  const d = new Date(`${day.trim()}T23:59:00-05:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const F = thesisFields();

/**
 * The analyst's note, in a run. What a note holds is How you write's to say: the field listed a paragraph's parts too,
 * and notes that only restated a waiting sale came out as paragraphs where one line was asked (ER-90, Dec 7).
 */
const RUN_NOTE =
  "Your note on the company and the stock, written by How you write. When this run proposed or placed a trade, the note is that trade's reason, written by \"A trade's reason\" in How you write.";

const schema = z.object({
  thesis_id: z.string().optional().describe("The stock's thesis id."),
  ticker: z.string().optional().describe("The stock's ticker."),
  analyst: z.string().optional().describe("Whose stock, by the analyst's name, when more than one analyst holds or watches it."),
  // A run's note has no length cap, as update_thesis's rationale had none; the chat's keeps main's (below).
  note: z.string().min(10).describe(RUN_NOTE),
  verdict: F.verdict.optional(),
  // A review may move the thesis's state in the same save (lib/agent/thesis-review.ts).
  conviction: F.conviction.optional(),
  conviction_rationale: F.conviction_rationale.optional(),
  outlook: F.outlook.optional(),
  opinion: F.opinion.optional(),
  answers_update_id: F.answers_update_id.optional(),
  trigger_id: z.string().optional().describe("The fired trigger this note answers, by id, when more than one fired."),
  // The chat's: the owner's note to several stocks, one analyst or the account.
  tickers: z.array(z.string()).optional().describe("For one note to two or more stocks: their tickers."),
  analyst_id: z.string().optional().describe("For a note every run of one analyst reads at the top."),
  whole_account: z.boolean().optional().describe("For a note every run reads at the top."),
  pinned_until: z
    .string()
    .optional()
    .describe("YYYY-MM-DD: keep a note to several stocks above their Activity lines until then, at most two weeks, so every look at them reads it first. A note to an analyst or the account lasts a week unless given an end."),
  about_date: z.string().optional().describe("YYYY-MM-DD: the market date the note is about, when there is one."),
});

const THE_CHATS = { thesis_id: true, note: true, tickers: true, analyst_id: true, whole_account: true, pinned_until: true, about_date: true } as const;
/** A review by the stock's analyst: the note that ends a review, with its verdict and any change to conviction or outlook. */
const A_LOOKS = { ticker: true, note: true, verdict: true, conviction: true, conviction_rationale: true, outlook: true, opinion: true, answers_update_id: true, trigger_id: true } as const;
/** Every other run's note: the stock and the text. */
const A_RUNS = { ticker: true, note: true } as const;
/** The runs that review a thesis: the morning run and the trigger run. */
/** The post-trade write-up shares the trigger run's mode and is not one: its trade is made, and its note is that trade's reason. */
const isLook = (ctx: { runMode?: string; afterAutoTrade?: boolean }) => (ctx.runMode === "MORNING_PLAN" || ctx.runMode === "INTRADAY_TACTICAL") && !ctx.afterAutoTrade;
const isChat = (ctx: { runMode?: string }) => ctx.runMode === "PRINCIPAL_CHAT";

/** Each caller's fields: a run's note has a thesis; a trigger run's thesis and trigger are code's; the Portfolio Manager's note has no verdict. */
function schemaFor(ctx: { runMode?: string; runStock?: unknown; afterAutoTrade?: boolean; analystId?: string | null }) {
  if (isChat(ctx)) return schema.pick(THE_CHATS).extend({ note: z.string().min(10).max(Math.max(NOTE_CHARS, SHARED_NOTE_CHARS)).describe("The note, in the owner's words.") });
  // A run names the stock by its ticker; code finds its thesis (thesisOfTicker). A quiet watch is a row of the
  // morning book with no id, and a note sent to an id from memory was lost (ACN, Dec 7, 2026).
  const ticker = z.string().describe("The stock's ticker.");
  // A run across the account (the Portfolio Manager) names whose stock when two analysts have it, as withdraw_trade does.
  if (!isLook(ctx)) return schema.pick(ctx.analystId ? A_RUNS : { ...A_RUNS, analyst: true }).extend({ ticker });
  // A review ends with its verdict, so its schema requires one of the four: a note sent without one was refused and
  // sent again, a request each time. A caller that skips the schema still gets reviewProblem's words.
  const look = schema.pick(A_LOOKS).extend({ ticker, verdict: z.enum(VERDICTS).describe(F.verdict.description ?? "") });
  return ctx.runStock ? look.omit({ ticker: true, trigger_id: true }) : look;
}

/**
 * A run's stock by its ticker: the run's analyst's open thesis on it, or, for a run with no analyst of its own (the
 * Portfolio Manager), the account's one open thesis on it. Its id, or the reason there is none, in words that say
 * what to do instead.
 */
export async function thesisOfTicker(
  ticker: string,
  ctx: { userId: string; accountId?: string | null; analystId?: string | null; runEnvironment?: "PAPER" | "LIVE" },
  analyst?: string,
): Promise<{ id: string } | { refused: string }> {
  const T = ticker.trim().toUpperCase();
  const open = await prisma.thesis.findMany({
    // The run's account and book, never only its owner: a note can't land on another account's thesis, or a live run's on a paper one.
    where: { userId: ctx.userId, ...(ctx.accountId ? { accountId: ctx.accountId } : {}), ticker: T, status: { in: [...LIVE] }, ...inBook(ctx.runEnvironment) },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, researchRun: { select: { agentConfigId: true, agentConfig: { select: { name: true } } } } },
  });
  const mine = ctx.analystId ? open.find((t) => t.researchRun?.agentConfigId === ctx.analystId) : undefined;
  if (mine) return { id: mine.id };
  if (!open.length) return { refused: `${T} has no thesis we hold or watch, so there is nothing to note on. To start one, send it to research (dispatch_thesis_research); to pass, pass_on_stock.` };
  const nameOf = (t: (typeof open)[number]) => t.researchRun?.agentConfig?.name ?? "another analyst";
  // By name, so the same stock names its analysts the same way every time.
  const whose = [...new Set(open.map(nameOf))].sort((a, b) => a.localeCompare(b)).join(" and ");
  if (ctx.analystId) return { refused: `${T} is ${whose}'s stock, not this analyst's, so the note isn't written. Its analyst's runs note it; to hand it over, say so in your closing lines.` };
  const named = analyst?.trim().toLowerCase();
  const theirs = named ? open.filter((t) => nameOf(t).toLowerCase() === named) : open;
  if (theirs.length === 1) return { id: theirs[0].id };
  if (named && !theirs.length) return { refused: `${analyst!.trim()} has no open thesis on ${T}; ${whose} ${open.length > 1 ? "have" : "has"}. Name one of them (analyst).` };
  return { refused: `${T} is on ${open.length} analysts' books (${whose}), so the note isn't written. Name whose (analyst).` };
}

/** A shared note is read by everyone it covers, on Paper and Live alike: why an outside app can't write this one, or null. */
async function reachesTheOtherAccount(ctx: ToolContext, audience: NoteAudience, analystId: string | undefined, tickers: string[]): Promise<string | null> {
  if (audience === "ANALYST") return onTheOtherAccount(ctx, analystId);
  const covered =
    audience === "STOCKS"
      ? (await prisma.thesis.findMany({ where: { userId: ctx.userId, ticker: { in: tickers }, status: { in: [...LIVE] } }, select: { id: true, researchRun: { select: { agentConfigId: true } } } })).map((t) => ({ analystId: t.researchRun?.agentConfigId, thesisId: t.id }))
      : (await prisma.agentConfig.findMany({ where: { accountId: ctx.accountId }, select: { id: true } })).map((a) => ({ analystId: a.id, thesisId: undefined }));
  for (const c of covered) {
    const why = await onTheOtherAccount(ctx, c.analystId, c.thesisId);
    if (why) return `${why} A note to ${audience === "STOCKS" ? "these stocks" : "every run"} is read there too: write it on one stock (thesis_id) or to one analyst (analyst_id) instead.`;
  }
  return null;
}

export const writeNoteTool = withReplyLines(defineTool({
  description: "Writes your note on a stock: one line in its Activity that the owner and the next run on it read, ending a review with your verdict.",
  descriptionFor: (ctx) =>
    isChat(ctx)
      ? "Writes the owner's note: their reasoning, what they are waiting for, what would change their mind, in their words. On one stock (thesis_id), or once to several stocks (tickers), one analyst or the whole account, where every stock it covers reads it. Information only — a price, size or condition they agreed to is a trigger (edit_triggers) or a trade, never text in a note. Only after they asked for the note, said yes when you asked them, or told you what they will do with a stock we hold or watch: what they decided and the reason they gave, never yours. The analyst reads their newest notes first on every review."
      : isLook(ctx)
        ? "Ends your look at a stock: one note in its Activity that the owner and the next run read, with your verdict on the thesis. If the evidence changed how confident you are, or what you expect of the stock, send the new conviction or outlook with its reason in this same call."
        : "Writes your note on a stock: one line in its Activity that the owner and the next run on it read.",
  schema,
  schemaFor,
  // The card is the chat's screen's; the agent reads what was saved and the stock's triggers against the price (expert review 4.3-1).
  forModel: withoutCard,
  // A trigger run notes its own stock and the trigger that fired (tactical-run.ts).
  fromRun: (ctx) => (ctx.runStock ? { thesis_id: ctx.runStock.thesisId, trigger_id: ctx.runStock.triggerId } : null),
  ui: "tool-ui" as const,
  gateLog: "write_note",
  progressLabel: () => "Writing a note",

  execute: async (args, ctx) => {
    if (!isChat(ctx)) {
      // A trigger run's stock comes from the run (fromRun); every other run names its ticker.
      let thesisId = args.thesis_id;
      if (!thesisId) {
        if (!args.ticker?.trim()) return { summary: "Name the stock's ticker. Nothing written.", data: { ok: false, error: "no_thesis" }, sources: [] };
        const found = await thesisOfTicker(args.ticker, ctx, args.analyst);
        if ("refused" in found) return { summary: `Nothing written. ${found.refused}`, data: { ok: false, error: "no_thesis", fix: found.refused }, sources: [] };
        thesisId = found.id;
      }
      if (isLook(ctx)) {
        const row = await prisma.thesis.findFirst({ where: { id: thesisId, userId: ctx.userId }, select: { ticker: true, direction: true, conviction: true, outlook: true } });
        if (row) {
          const problem = reviewProblem({
            verdict: args.verdict,
            convictionFrom: row.conviction,
            convictionTo: args.conviction,
            convictionReason: args.conviction_rationale,
            outlookFrom: row.outlook,
            outlookTo: args.outlook,
            outlookReason: args.opinion,
            hasView: row.direction === "LONG" || row.direction === "SHORT",
          });
          if (problem) return { summary: `Nothing written on $${row.ticker}. ${problem}`, data: { ok: false, error: "review_not_ended", fix: problem }, sources: [] };
        }
      }
      const saved = await saveThesis(
        {
          thesis_id: thesisId,
          rationale: args.note,
          verdict: args.verdict,
          conviction: args.conviction,
          conviction_rationale: args.conviction_rationale,
          outlook: args.outlook,
          opinion: args.opinion,
          answers_update_id: args.answers_update_id,
          trigger_id: args.trigger_id,
        },
        ctx,
        { noteAnswer: true },
      );
      return withTriggersNow(saved, thesisId, ctx);
    }
    const tickers = [...new Set((args.tickers ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean))];

    const newestOf = (book: object) =>
      prisma.thesis.findFirst({
        where: { userId: ctx.userId, ticker: tickers[0], status: { in: [...LIVE] }, ...book },
        orderBy: { createdAt: "desc" },
        select: { id: true, ticker: true, researchRun: { select: { agentConfigId: true } } },
      });
    // One stock: a NOTE line in its Activity, as before.
    const oneStock = args.thesis_id
      ? await prisma.thesis.findFirst({ where: { id: args.thesis_id, userId: ctx.userId }, select: { id: true, ticker: true, researchRun: { select: { agentConfigId: true } } } })
      : tickers.length === 1 && !args.analyst_id && !args.whole_account
        ? // The book the app is on first, then the other: the chat covers both.
          ((await newestOf(inBook(ctx.runEnvironment))) ?? (await newestOf({})))
        : null;
    if (args.thesis_id && !oneStock) return { summary: `No thesis ${args.thesis_id} on this account — nothing written.`, data: { items: [] }, sources: [] };
    if (oneStock) {
      const elsewhere = await onTheOtherAccount(ctx, oneStock.researchRun?.agentConfigId, oneStock.id);
      if (elsewhere) return { summary: elsewhere, data: { items: [] }, sources: [] };
      const quote = await getLiveQuote(oneStock.ticker, { caller: "other", creds: ctx.alpacaCreds });
      const id = await writeNote({ thesisId: oneStock.id, text: args.note.slice(0, NOTE_CHARS), runId: ctx.runId ?? null, priceAtTime: quote.quote?.c ?? null });
      return {
        summary: id ? `Note written on $${oneStock.ticker} (${id}).` : `The note on $${oneStock.ticker} did not save.`,
        data: { items: [{ kind: "ticker" as const, ticker: oneStock.ticker, text: args.note.slice(0, 140) }] },
        sources: [],
      };
    }

    // More than one stock: one shared note. The first audience named is the one used.
    const audience: NoteAudience | null =
      tickers.length > 0 ? "STOCKS" : args.analyst_id ? "ANALYST" : args.whole_account ? "ACCOUNT" : null;
    if (!audience) {
      return { summary: "Name who the note is for: thesis_id for one stock, or tickers, analyst_id or whole_account. Nothing written.", data: { items: [] }, sources: [] };
    }
    if (audience === "ANALYST") {
      const own = await prisma.agentConfig.findFirst({ where: { id: args.analyst_id, userId: ctx.userId }, select: { id: true } });
      if (!own) return { summary: `No analyst ${args.analyst_id} on this account — nothing written.`, data: { items: [] }, sources: [] };
    }
    const elsewhere = ctx.fromApp ? await reachesTheOtherAccount(ctx, audience, args.analyst_id, tickers) : null;
    if (elsewhere) return { summary: elsewhere, data: { items: [] }, sources: [] };
    const { id, pinnedUntil, adjusted } = await writeSharedNote({
      userId: ctx.userId,
      author: "OWNER",
      runId: ctx.runId ?? null,
      body: args.note,
      audience,
      analystId: args.analyst_id ?? null,
      tickers,
      eventDate: args.about_date ?? null,
      pinnedUntil: endOfDay(args.pinned_until),
      creds: ctx.alpacaCreds,
    });
    const to = audience === "STOCKS" ? tickers.map((t) => `$${t}`).join(", ") : audience === "ANALYST" ? "that analyst's runs" : "every run";
    const until = pinnedUntil ? `, until ${new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(pinnedUntil)}` : "";
    return {
      summary: `Note written to ${to}${until} (${id}).${adjusted.length ? ` Changed on save: ${adjusted.join("; ")}.` : ""}`,
      data: {
        items: [
          ...(audience === "STOCKS" ? tickers.map((t) => ({ kind: "ticker" as const, ticker: t, text: args.note.slice(0, 140) })) : [{ kind: "generic" as const, text: `To ${to}: ${args.note.slice(0, 140)}` }]),
        ],
      },
      sources: [],
    };
  },
}));
