/**
 * The morning run, the trigger run and the post-trade write-up, the Writer
 * and the Holding refresh, and the chat, on the three parts: each part's
 * words are the old builder's (./__fixtures__/before.ts), or changed only by
 * the moves docs/plans/AGENT_ENGINE.md names:
 * - the house rules carry the line on weighing the Market and portfolio
 *   context again (it was its own block for a day);
 * - the analyst's text carries its fence (sectors, market cap, exclusions)
 *   where it narrows, which was the chat's scope block;
 * - the date line opens every first message; the run's task is its message;
 * - the morning run's regime rules are its own text, the watched stocks at
 *   their buy price its kickoff, its refused calls a read;
 * - the trigger run's fire is said once, in the message from the trigger check;
 * - the Writer's five rule texts are one, its own text one, its brief its
 *   message, and on a refresh the stock is its row;
 * - the chat's book and each analyst's room ride on your newest message; the
 *   pinned analyst's name and id open its analyst text;
 * - context read up front (ER-189, lib/agent/engine/calls.ts): the morning
 *   run's book is its get_stocks read, made before its first message, so its
 *   first step no longer asks for it;
 * - the action tools, one job each (2026-11-18): every sentence that named
 *   an old tool names the new one (./__fixtures__/tool-renames.ts);
 * - the thesis fields (2026-11-24): every paragraph that named the old fields
 *   or the research note reads as rewritten (./__fixtures__/thesis-fields-text.ts);
 * - the trigger run's line on `said` (2026-11-30) names what the row carries
 *   (./__fixtures__/said-line-text.ts).
 * - the pullback playbook's review (2026-12-02): its summary, Needs, confirm
 *   line, buy and floor read as reviewed (./__fixtures__/t1-text.ts).
 * - the buy side's review (0.3, 2026-12-02): the earnings drift's, the
 *   pullback's and before an event's words on who belongs, and before an
 *   event's buy near the 50-day dropped (./__fixtures__/t1-text.ts).
 * - the Writer's leftovers (5.5, 2026-12-03): the KPI sentence on a refresh,
 *   and the promotion paragraph moved to its skill (./__fixtures__/review-leftovers-text.ts).
 * - expert review F1's second read (2026-12-06), each rule said once: the
 *   morning run's own text, How you write and Reading a stock were rewritten
 *   whole and are read from their files; the research rules, the Writer's and
 *   the Holding refresh's own text and the analyst's rules changed by the
 *   swaps in ./__fixtures__/review-f1-rules-text.ts; a run's message ends
 *   when its facts end.
 * - the stable prefix (docs/plans/TOOLS.md, PR 2, 2026-12-10): the analyst's
 *   room (its "Positions:" line) leaves its text, the same on every run, for
 *   the first message's analyst_room.
 * - ER-189 (2026-12-17): the analyst, the playbooks, the market, the account,
 *   the stock and the situations are up-front calls, made through each tool
 *   (./calls.ts), no longer parts: their words are each tool's own, pinned by
 *   its tests and the wire goldens. What is left here is the instructions and
 *   the message.
 * - each agent sent what its decisions need (the positions design, PRs 8 and
 *   9, 2026-12-11): the Writer and the Holding refresh no longer read the
 *   room (neither buys); ER-189 PR E (2026-12-17): the trigger run reads its
 *   stock's trades with get_trades before it starts, not the portfolio snapshot.
 * - ER-208 (2026-12-17): the house rules say the trading call is the agent's,
 *   made inside the owner's settings (./__fixtures__/er-208-text.ts).
 * - ER-217 to ER-221 (2026-12-18): the Writer writes less: a refresh sends the
 *   fields that changed, no bull case, a shorter opinion, and the line on
 *   ending the run moved to the save's reply (./__fixtures__/writer-length-text.ts).
 * - a first opinion may run to about 400 words, and a business that fails its
 *   analyst's own test is a pass (2026-12-23, ./__fixtures__/opinion-length-text.ts).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { withEr189HResearch, withEr189HRules, withEr189HWriter } from "./__fixtures__/er-189-h-text";
import { withEr208Rules } from "./__fixtures__/er-208-text";
import { withPlaybookShape } from "@/lib/agent/engine/__fixtures__/playbook-shape-text";
import { withF3WriterNeeds } from "./__fixtures__/review-f3-text";
import { before, partsOf } from "./__fixtures__/before";
import { MORNING_CASES, asRunInput, type MorningCaseName } from "./__fixtures__/morning-run-cases";
import { TRIGGER_CASES, TRIGGER_KICKOFF, type TriggerCaseName } from "./__fixtures__/trigger-run-cases";
import { WRITER_CASES, WRITER_MESSAGE } from "./__fixtures__/writer-cases";
import { CHAT_CASES } from "./__fixtures__/chat-cases";
import { dailyRunRequest } from "@/lib/agent/system-prompt";
import { triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";
import { writerRequest } from "@/lib/agent/run-thesis-writer";
import { chatNewest, chatRequest } from "@/lib/agent/system-prompts/chat";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { writtenNote } from "@/lib/agent/triggers/note";
import type { Trigger } from "@/lib/agent/triggers/types";
import { dateLine } from "./engine";
import { withNewToolNames } from "./__fixtures__/tool-renames";
import { withThesisFields } from "./__fixtures__/thesis-fields-text";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { withReview55 } from "./__fixtures__/review-5-5-text";
import { withWhoMovesHeld } from "./__fixtures__/who-moves-text";
import { withWriterMoveHeld } from "./__fixtures__/writer-move-text";
import { withWatchWords } from "./__fixtures__/watch-words-text";
import { withReviewWords } from "./__fixtures__/review-words-text";
import { withFitsNowRefresh, withFitsNowRules, withFitsNowWriter } from "./__fixtures__/fits-now-text";
import { withEr149Own, withEr149Research } from "./__fixtures__/er-149-text";
import { withEr196Research } from "./__fixtures__/er-196-text";
import { withWriterLengthOwn, withWriterLengthResearch } from "./__fixtures__/writer-length-text";
import { withOutlookSteps } from "./__fixtures__/outlook-steps-text";
import { withOpinionBuildsResearch } from "./__fixtures__/opinion-builds-text";
import { withOpinionLengthResearch, withPassOrWaitWriter } from "./__fixtures__/opinion-length-text";
import { withEr149Ask } from "./__fixtures__/er-149-ask-text";
import { withHoldingNoneHeld, withHoldingLinesHeld, withHoldingThirdPass, withOwnersMoveRules } from "./__fixtures__/holding-none-text";
import { withEr189ERefresh } from "./__fixtures__/er-189-e-text";
import { withEr189FResearch } from "./__fixtures__/er-189-f-text";
import { withDayOnlyBuyLines } from "./__fixtures__/day-only-buy-lines-text";
import { withF1HoldingRefresh } from "./__fixtures__/review-f1-text";
import { withLeftovers } from "./__fixtures__/review-leftovers-text";
import { withReview111Research } from "./__fixtures__/review-1-11-text";
import { withStyleResearch } from "./__fixtures__/style-rules-text";
import { withSizingResearch } from "./__fixtures__/sizing-text";
import { withReview12Research } from "./__fixtures__/review-1-2-text";
import { shortIdOf } from "@/lib/agent/triggers/short-id";
import { withReview51Research, withReview51Rules } from "./__fixtures__/review-5-1-text";
import { withReview45Morning, withReview45Rules } from "./__fixtures__/review-4-5-text";
import { withReview53Morning } from "./__fixtures__/review-5-3-text";
import { readFileSync } from "fs";
import { join } from "path";
import { instructionText } from "./instructions";
import { withF1ResearchRules, withF1WriterOwn } from "./__fixtures__/review-f1-rules-text";

/** The rules as they read since 5.1, then 4.5 (the run summary's lines gone, ./__fixtures__/review-4-5-text.ts), then the owner's move (./__fixtures__/holding-none-text.ts). */
const withRules = (t: string) => withOwnersMoveRules(withReview45Rules(withReview51Rules(t)));

/** The trigger run's own text as its file has it, its imports left out: rewritten whole by unit 5.4 (Dec 2), so no longer the old one's. */
const TRIGGER_RUN_OWN = readFileSync(join(__dirname, "agents", "trigger-run.md"), "utf8").split(/\n@/)[0].trim();
const WRITEUP_OWN = readFileSync(join(__dirname, "agents", "post-trade-writeup.md"), "utf8").split(/\n@/)[0].trim();
/** The morning run's own text as its file has it, its imports left out: rewritten whole by expert review F1's second read (Dec 6: its work list in plain words, no list of tools), so no longer the old one's. */
const MORNING_RUN_OWN = readFileSync(join(__dirname, "agents", "morning-run.md"), "utf8").split(/\n@/)[0].trim();
/** How you write and Reading a stock as the rules have them, from the heading on: both rewritten whole by the second read (How you write at a third of the length, Reading a stock as three habits), so no longer the old ones. lib/agent/voice.test.ts holds their words. */
const HOW_YOU_WRITE = instructionText("rules.md").slice(instructionText("rules.md").indexOf("## How you write"));
/** The chat's own text as its file has it, its imports left out: rewritten whole by unit 5.2 (Dec 3), so no longer the old one's. */
const CHAT_OWN = readFileSync(join(__dirname, "agents", "chat.md"), "utf8").replace(/^@.*$/gm, "").trim();

const NOW = new Date("2026-11-17T15:55:00Z");
/** The house rules with the line on weighing the Market and portfolio context back in. */
const MARKET_RULE = before("morning.quiet")["instructions:market_block_rule"];
/** Expert review 2.4: the stock's data has a plain heading, and the stock's line names its playbook in words (or that it has none), the direction in lower case. */
const withReview24 = (text: string) =>
  text
    .replace("The GROUND-TRUTH DATA block in the first message is authoritative", "The stock's data in the first message is authoritative")
    .replace("check each against the GROUND-TRUTH DATA.", "check each against the stock's data.")
    .replace(/("stock": "[^"·]+ · [a-z]+ · )(LONG|SHORT)( · )([A-Z_]+)/g, (_m, head: string, dir: string, sep: string, id: string) => `${head}${dir.toLowerCase()}${sep}${getSetup(id)?.words.name ?? "no playbook"}`);

/** The research rules since outlook and conviction were told apart (2026-11-19): three lines of the old text, as they read now. */
const withOutlook = (text: string) => {
  const swaps: Array<[string, string]> = [
    [" In conviction_rationale say where the price sits against the Street's average and high.", " In outlook_reason say where the price sits against the Street's average and high."],
    ["revised up in the last 4 weeks is a reason for conviction;", "revised up in the last 4 weeks is a reason for a bullish outlook;"],
    [
      "- conviction: STRONG = top 2-3 calls per cycle; MEDIUM = the honest middle (most theses).\n",
      "- outlook: what you expect of the stock from here, which is the business and the price together. A good company whose price already says everything you believe is NEUTRAL, and that is a view worth saving.\n- conviction: how confident you are in the belief as written, whichever way it points, from the evidence. It is not how bullish you are. MEDIUM is the honest middle for a thesis nothing has tested yet. A move in the price or the chart is not a reason for it; what the price already reflects can be part of the belief.\n",
    ],
    ["scaled by conviction (LOW ×0.5 … STRONG ×1.25).", "scaled by conviction (LOW ×0.5, MEDIUM ×0.75, HIGH ×1)."],
  ];
  return swaps.reduce((s, [was, is]) => {
    if (!s.includes(was)) throw new Error(`the old research rules have no "${was.slice(0, 40)}"`);
    return s.replace(was, is);
  }, text);
};

// ER-189 H: the rule on the old block now names the reads made before the first message (./__fixtures__/er-189-h-text.ts).
const house = (old: Record<string, string>) => withEr208Rules(withEr189HRules(withRules(`${old["instructions:house_rules"]}\n\n${MARKET_RULE}`)));
const count = (text: string, part: string) => text.split(part).length - 1;

describe("the morning run", () => {
  const names = Object.keys(MORNING_CASES) as MorningCaseName[];
  const build = (name: MorningCaseName) => {
    const c = MORNING_CASES[name] as { analyst: never; runInput: unknown; pieces?: never };
    return dailyRunRequest(c.analyst, { ...asRunInput(c.runInput), portfolioPieces: c.pieces ?? undefined }, NOW);
  };

  it.each(names)("%s: every part is the old one's, moved as the plan says", (name) => {
    const old = before(`morning.${name}`);
    const now = partsOf(build(name));
    const c = MORNING_CASES[name] as { runInput: { triggersMatchingNow?: Array<{ action: string; ticker: string }> } };
    // Its own text is its file's (expert review F1's second read): the old steps, the list of what it can do and the regime's rules are not its words any more.
    expect(now["instructions:own"]).toBe(withPlaybookShape(MORNING_RUN_OWN));
    expect(now["instructions:house_rules"]).toBe(withPlaybookShape(house(old)));
    expect(now["instructions:how_you_write"]).toBe(withPlaybookShape(HOW_YOU_WRITE));
    const atBuy = (c.runInput.triggersMatchingNow ?? []).filter((t) => t.action === "ENTER").map((t) => t.ticker);
    expect(now["message:message"]).toBe(withPlaybookShape(
      `${withReview53Morning(withReview45Morning(old["message:kickoff"]))}${atBuy.length ? `\n\nWatched stocks at their buy price this morning: ${atBuy.join(", ")}.` : ""}`,
    ));
    expect(now["message:line"]).toBe(withPlaybookShape(dateLine(NOW, "PAPER")));
    // Everything else it reads is an up-front call (ER-189): no part of its own.
    expect(Object.keys(now).filter((k) => k.startsWith("instructions:"))).toEqual(withPlaybookShape(["instructions:own", "instructions:house_rules", "instructions:how_you_write"]));
    expect(Object.keys(now).filter((k) => k.startsWith("message:")).sort()).toEqual(["message:line", "message:message"]);
  });
});

describe("a trigger fire: the trigger run and the post-trade write-up", () => {
  const names = Object.keys(TRIGGER_CASES) as TriggerCaseName[];
  const args = (name: TriggerCaseName) => {
    const { pieces, ...rest } = TRIGGER_CASES[name] as (typeof TRIGGER_CASES)[TriggerCaseName] & { pieces?: unknown };
    return { ...(rest as never as Parameters<typeof triggerRunRequest>[0]), portfolioPieces: (pieces as never) ?? null };
  };
  const more = `${TRIGGER_KICKOFF.contextSuffix}${TRIGGER_KICKOFF.coFiredSuffix}`;

  // Expert review F2-3: the row names each trigger by its short id among the row's ids (triggers/short-id.ts).
  const idsIn = (text: string | undefined) => [...(text ?? "").matchAll(/\[id ([^\]]+)\]/g)].map((m) => m[1]);
  it.each(names)("%s: every part is the old one's, and the fire is said once, in the message", (name) => {
    const old = before(`trigger.${name}`);
    const built = triggerRunRequest(args(name), { more }, NOW);
    const now = partsOf(built);
    const a = args(name);
    // Each one's text is its file's: the trigger run's (unit 5.4), the write-up's (unit 5.6).
    expect(now["instructions:own"]).toBe(withPlaybookShape(a.autoTrade ? WRITEUP_OWN : TRIGGER_RUN_OWN));
    expect(now["instructions:house_rules"]).toBe(withPlaybookShape(house(old)));
    expect(now["instructions:how_you_write"]).toBe(withPlaybookShape(HOW_YOU_WRITE));
    // The analyst, its playbooks, the market, the stock and its situations are up-front calls (ER-189): no part of their own.
    expect(Object.keys(now).filter((k) => k.startsWith("message:")).sort()).toEqual(["message:line", "message:message"]);
    // The message: the trigger and its price once, what else the check knows, and nothing after the facts: the job is in the instructions (expert review F1-31).
    const t = a.trigger as Trigger;
    const message = now["message:message"];
    expect(message).not.toMatch(/No one answers|every turn calls a tool|can't trade on this run|Find out what is going on/);
    expect(count(message.replace(more, ""), sentenceOf(t))).toBe(withPlaybookShape(1));
    // Both say the fire: the trigger's sentence is what it does, with no code word for the action (units 5.4, 5.6).
    // With no row, the full id: there is no row to name it by.
    const shownId = (a.stock as { row?: unknown }).row == null ? t.id : shortIdOf(t.id, idsIn(old["message:stock_row"]));
    expect(message).toContain(withPlaybookShape(`(trigger ${shownId}${t.source === "PRINCIPAL" ? ", which the owner wrote" : ""}).`));
    expect(message).not.toContain(withPlaybookShape("declared action"));
    if (a.fired?.price != null) expect(message).toContain(withPlaybookShape(`at $${a.fired.price.toFixed(2)} (trigger`));
    expect(message).toContain(withPlaybookShape(TRIGGER_KICKOFF.coFiredSuffix.trim()));
    // The trigger's note is said once in the whole request: beside its id on a row read in full, else in the message (ER-139).
    const note = writtenNote(t);
    const reads = (built.calls ?? []).map((c) => String((c.forModel as { value?: unknown }).value ?? "")).join("\n\n");
    if (note) expect(count(built.instructions + reads + built.message, note)).toBe(withPlaybookShape(1));
    // A give-back off the high still says the tracked high and the sale line, as a fact (unit 5.4).
    if (old["message:fired_trigger"].includes("THE PEAK IS AUTHORITATIVE")) expect(message).toContain(withPlaybookShape("is measured from"));
  });

  it("the write-up's message says the trade the Auto trigger made", () => {
    const message = partsOf(triggerRunRequest(args("auto_sale"), { more }, NOW))["message:message"];
    expect(message).toContain(withPlaybookShape("It made its trade with no analyst deciding. The sale of 60 shares is waiting for your approval."));
    expect(message.startsWith("Your Auto-sell on $CASE fired: ")).toBe(withPlaybookShape(true));
  });
});

describe("the Writer and the Holding refresh", () => {
  const names = Object.keys(WRITER_CASES) as Array<keyof typeof WRITER_CASES>;
  const RESEARCH = ["date_awareness", "research_note", "thesis_claim", "earnings_triggers", "what_the_owner_reads"];
  /** The four sentences of its own text that named where the old blocks were. */
  const own = (job: string, decision: string) =>
    `${job}\n\n${decision}`
      .replace("a refresh starts from the existing thesis in the first message, not from scratch", "a refresh starts from the existing thesis (the stock's row in the first message), not from scratch")
      .replace("The refresh starts from the existing thesis in the first message, not from scratch", "The refresh starts from the existing thesis (the stock's row in the first message), not from scratch")
      .replace("send remove_trigger_ids naming the buy and Stop watching ids from the existing thesis", "send remove_trigger_ids naming the buy and Stop watching ids from the stock's row")
      .replace("- The promotion (this refresh is part of a PAPER→LIVE promotion):", "- A promotion (the row's paper_record: this refresh is part of a PAPER→LIVE promotion):")
      .replace("(edit_triggers, by its id in the existing thesis)", "(edit_triggers, by its id on the stock's row)");

  it.each(names)("%s: every part is the old one's, moved as the plan says", (name) => {
    const old = before(`writer.${name}`);
    const c = WRITER_CASES[name] as Parameters<typeof writerRequest>[0];
    const built = writerRequest({ ...c, stockRow: c.existingThesis ? { stock: "CASE" } : null }, WRITER_MESSAGE, NOW);
    const now = partsOf(built);
    expect(now["instructions:house_rules"]).toBe(withEr208Rules(withEr189HRules(withFitsNowRules(withPlaybookShape(withRules(`${old["instructions:house_rules"]}\n\n${old["instructions:market_block_rule"]}`))))));
    expect(now["instructions:how_you_write"]).toBe(withPlaybookShape(HOW_YOU_WRITE));
    // Its one document imports the rules and the research rules, each where it printed (T1's words applied, ./__fixtures__/t1-text.ts).
    expect(now["instructions:research_rules"]).toBe(withOpinionLengthResearch(withOpinionBuildsResearch(withOutlookSteps(withWriterLengthResearch(withEr189HResearch(withEr189FResearch(withEr196Research(withEr149Research(withReviewWords(withPlaybookShape(withF1ResearchRules(withReview12Research(withReview51Research(withSizingResearch(withStyleResearch(withLeftovers(withReview111Research(withReview24(withThesisFields(withOutlook(withNewToolNames(RESEARCH.map((k) => old[`instructions:${k}`]).join("\n\n")))))))))))))))))))))));
    // Expert review 5.5 rewrote both agents' words past their first paragraph (./__fixtures__/review-5-5-text.ts); its leftovers moved the promotion paragraph to its skill (./__fixtures__/review-leftovers-text.ts).
    expect(now["instructions:own"]).toBe(withPassOrWaitWriter(withWriterLengthOwn(withEr189HWriter(withEr189ERefresh(withEr149Own(withFitsNowRefresh(withFitsNowWriter(withReviewWords(withWatchWords(withPlaybookShape(withF3WriterNeeds(withF1WriterOwn(withF1HoldingRefresh(withDayOnlyBuyLines(withHoldingThirdPass(withHoldingLinesHeld(withHoldingNoneHeld(withWriterMoveHeld(withWhoMovesHeld(withLeftovers(withReview24(withReview55(withThesisFields(withNewToolNames(own(old["instructions:job"], old["instructions:decision"]))))))))))))))))))))))))));
    // The analyst, its playbooks and the stock are up-front calls (ER-189): no part of their own.
    expect(Object.keys(now).filter((k) => k.startsWith("message:")).sort()).toEqual(["message:line", "message:message"]);
    // Its message is the sender's brief as the old message had it, then the ask.
    const brief = ["why_sent", "sender_notes", "idea_source", "chat_found", "go"].map((k) => old[`message:${k}`]).filter(Boolean);
    expect(now["message:message"]).toBe(withEr149Ask(withPlaybookShape(brief.join("\n\n"))));
  });
});

describe("the chat", () => {
  it.each(Object.keys(CHAT_CASES) as Array<keyof typeof CHAT_CASES>)("%s: every part is the old one's, moved as the plan says", (name) => {
    const old = before(`chat.${name}`);
    // The analyst, the account, its held stocks, the market and the digest are calls on each message (ER-189): the instructions are its file's alone.
    const now = partsOf(chatRequest("PAPER"));
    expect(now["instructions:own"]).toBe(withPlaybookShape(CHAT_OWN));
    expect(now["instructions:house_rules"]).toBe(withPlaybookShape(house(old)));
    expect(now["instructions:how_you_write"]).toBe(withPlaybookShape(HOW_YOU_WRITE));
    expect(now["instructions:the_analyst"]).toBeUndefined();
    const newest = partsOf({ ...chatRequest("PAPER"), parts: [] }, chatNewest(NOW, "PAPER"));
    expect(newest["newest:line"]).toBe(withPlaybookShape(dateLine(NOW, "PAPER")));
  });
});
