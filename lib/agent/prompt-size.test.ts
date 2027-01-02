/**
 * prompt-size.test.ts — a prompt can't get longer by accident
 * (docs/plans/AGENT_KNOWLEDGE_PLAN.md, "How we check it").
 *
 * Each of the five agent prompts is built from one fixed sample input and its
 * length is compared with the number recorded here. Any change to a prompt
 * changes its number, so the change shows in the PR:
 *   - a PR that deletes lowers the number;
 *   - a PR that makes a prompt longer raises it by hand and says why in the PR.
 * A lesson rarely belongs in a prompt: one setup → the setup list; one stock
 * or action → the tool's reply; every agent → the shared file; must never
 * happen → a check in the code.
 *
 * Characters, not tokens (about 4 characters to a token).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { zodSchema } from "ai";
import { SAMPLE_PROMPTS } from "@/lib/agent/__fixtures__/sample-prompts";
import { MODES } from "@/lib/agent/modes";
import { createResearchTools } from "@/lib/agent/tools";

const RECORDED: Record<keyof typeof SAMPLE_PROMPTS, number> = {
  // 2026-11-04: +1,311 each, the voice rules' podcaster length, the view a note takes, the neighbor test and the desk words they ban (lib/agent/voice.ts).
  // 2026-11-06: tactical −32, the sample row carries its situation's fields, not every field (ROW_FIELDS in lib/agent/row-for-model.ts).
  // 2026-11-12: +223 / +239 each, the house rules' sentence on the Market and portfolio block (the snapshot wins over the digest and an account lookup); the daily run's cash line points to the snapshot (lib/agent/portfolio-block.ts).
  // 2026-11-16: +10 / −8, a stock has triggers and nothing else: the situation texts say the buy, the floor and an upside level, edited by id, with no plan.
  // 2026-11-18: −193, the morning run's instructions are one fixed text and the analyst, the market and portfolio and the book's week are blocks of the first message (now counted here, its start of the day included): the ═══ banners go.
  // 2026-11-18: +168, an agent is instructions, context and tools: the date line opens the first message, the house rules carry the line on weighing the Market and portfolio context again, the analyst carries its fence, and the regime's rules are its own text (no cash line that changes by run).
  // 2026-11-18: +59, the cash comes back in the kickoff when the snapshot couldn't be read (the sample has no snapshot).
  // 2026-11-18: −61, the analyst's fence prints only where it narrows (the three lines for an unfenced analyst changed three of six morning decisions).
  // 2026-11-18: +45, context read by subject: the book is in the first message (the analyst's get_stocks read), so the first step reads it there and calls get_portfolio_context alone.
  // 2026-11-18: −3, the action tools one job each: the instructions name write_note where they named update_thesis.
  // 2026-11-19: +712, situations are skills: what an analyst may do on a holding, a watch and a stock just sold is said once, in the morning run's own instructions.
  // 2026-11-20: +1,313 each, how a review ends: the verdict, and when conviction and outlook change, imported by the morning run and the trigger run.
  // 2026-11-20: +32, step 2 names the `stocks` table in place of the quiet lines (lib/agent/stock-table.ts).
  // 2026-11-24: +3,723, the thesis fields: How you write says how the opinion is written and that a note is about the company and the stock, never the app; Reading a stock says what each part of a thesis is for; how a review ends rewrites the opinion when a review changed the analyst's call, and leaves it when news moves the case a little.
  // 2026-11-24: +615, a missed KPI is a hard look, not the verdict by itself; the opinion is rewritten when the price has moved past what it says the price assumes; a valuation names what it assumes.
  // 2026-11-30: −10, the opinion has a length (300 to 450 words) and says each thing once; a review rewrites it when its call changed, no longer on a trade or a price move alone; the triggers are no longer "the plan".
  // 2026-12-01: +31, conviction moves when the evidence changed how sure the analyst is, never against the verdict; the opinion is rewritten when the evidence or the price changed what the analyst would do.
  // 2026-12-01: +437, a trade the review proposes is part of its call: the opinion supports it, rewritten if the stored one doesn't.
  // 2026-12-01: +194, what you can do with a trade that waits for the owner: leave it, withdraw it, or replace it (one card per stock).
  // 2026-12-02: +339, expert review 0.2: at a turn up, a watch whose buy fires near its 52-week high and ahead of the S&P over the month is bought at the cautious market's half size, breakout or not.
  // 2026-12-03: +19, expert review 4.1: a risk-off market halves place_trade's size too; open risk is said with no cap.
  // 2026-12-03: +10, expert review 1.11-8: only the owner lowers a working floor.
  // 2026-12-03: +6,393, gap g-style-rules-shared: the regime and cash-duty rules leave the morning run's text for the playbooks, and the run reads its analyst's playbooks' Needs and rules once, under its own heading after the book's week (the playbook_rules fact).
  // 2026-12-03: +14, gap g-heavy-close-up-day: the pullback's heavy close under the 50-day sells on a down day.
  // 2026-12-04: −10, the owner: a stop he declined the sale of stays, and only he lowers one (no "working" floor).
  // 2026-12-04: +213, g-sizing-ways: the brief's trade size and most in one stock, and the agent picks a full or half buy (the market halves nothing).
  // 2026-12-04: +1,402, g-audit-deep-line and g-audit-too-volatile: buying.md, when the stop doesn't fit the buy (wait, pass, or buy half; withdraw a waiting buy first, trim a sent one).
  // 2026-12-04: +969, expert review 5.1: the house rules open with the owner's decisions final and views weighed; a trigger is a decision made ahead of time; Reading a stock names the playbook and the strategy; the opinion's rules move to opinion-rules.md, read through how a review ends, with how conviction is earned.
  // 2026-12-04: +48, expert review 4.4: get_stock_data has no news; the stock's news is the web search before its note.
  // 2026-12-04: +202, expert review 4.5: no run summary; complete_run checks the work list, then the run ends with a few plain lines; a trade already waiting that a review keeps makes the opinion agree with it.
  // 2026-12-04: +114, expert review 1.10-6/7: the base breakout buys once the market has turned up, and the momentum flag buys a leader on the turn at half.
  // 2026-12-04: +284, g-who-moves: on a holding, send it to the Writer for a new playbook or propose a move to another analyst.
  // 2026-12-05: +38, review of #1259: the house rules add a stock the owner moves to what the owner decides.
  // 2026-12-04: −199, expert review 5.3-5: complete_run is deleted; the run ends when every stock on its work list has its note or its trade, and its runner checks the list.
  // 2026-12-05: −494, expert review 5.3-1 to 5.3-4: the morning text rewritten, each thing said once; after the work list it reads down its watches; a stock answered this morning with nothing new gets one line; the playbooks' market lines decide a buy; the owner's settings named as Settings names them; the kickoff drops what the instructions say.
  // 2026-12-05: +1,522, expert review 1.15: the sample analyst has no playbooks chosen, so it reads all of them, now with the leader after a sector sell-off's Needs and rules.
  // 2026-12-06: +88, expert review F1-23: a playbook's text in plain words ("a long uptrend" spelled out where the book's name for it stood, a normal day's move beside ATR).
  // 2026-12-06: −9,113, expert review F1's second read (each rule said once): How you write at a third of the length and Reading a stock as three habits (F1-18, F1-19); one home each for the verdict, conviction, the outlook and the opinion (F1-17); what holds every time where the list of tools stood, and the work list with no field names (F1-20); who may lower a floor is a line among the analyst's rules (F1-21).
  // 2026-12-06: +449, second review of the same: How you write keeps three lessons, a sentence each (a refused trade, the reason is the case and not the run's log, nothing that didn't happen is a reason; +317); the opinion is sent whole (+54); the Floors line says the owner's floor can be raised and stays theirs, and names a watch's Stop watching line (+78).
  // 2026-12-07: +147, expert review F3: How you write's note paragraph says one thought a sentence (a sentence that needs a semicolon is two) and 60 to 90 words in all, since 0 of 16 replay notes fit (+83); the compounder's add on weakness never under its floor, and its flush sale a Sell if above put on the stock at the review that finds it far under its floor (+64).
  // 2026-12-07: +81, the second read of the same: How you write's example note is four sentences of one thought each, with no semicolon, and its first sentence says what you are doing even when you can't find why it moved (+44); the compounder's flush sale is put on at the review that finds it far under its floor (+37).
  // 2026-12-07: −55, the lead's read of #1334: How you write's example note ends on what would change the mind in the business (a weak quarter in its own orders), not a close under the stop or a second report.
  // 2026-12-08: +134, review 1.16 piece 1: Reading a stock says the research's date is in front of the agent, to send a stock back for research when what it knows is out of date for the decision (the stale label dropped, the owner's call).
  // 2026-12-09: −7,571, expert review 1.16-6: the morning run reads its playbooks as an index (each by its name and what it is) in place of their needs and rules; any one in full is read_knowledge_library, the same text a run on a stock reads (this sample names no playbooks, so it lists all of them). Its words say it has its playbooks by name and reads one before a buy on it (+61).
  // 2026-12-09: +739, expert review 1.16-7: a stock on the watching playbook, in one import both trading runs read (watching.md): it waits there for a way in, moves onto a way's playbook when one starts and back when it fails, and is bought only once moved or with its floor named.
  // 2026-12-09: +17, Dave's words (a Review trigger, a buy, a setup): watching.md says a stock on the watching playbook waits for a buy, each Review trigger's reason naming the playbook it moves onto (no "way in", no "look").
  // 2026-12-09: +460, expert review 1.16 (Dave's yes): the playbooks' words rewritten, the plan first in what each is (how it's bought, how it's sold, how long it's held, then why it works); its rules keep size, adds, reports, how the floor moves and after a sale; the morning sample's index lines grow with them. Rebased onto #1389 (Dave's words: a buy, a Review trigger): each watching playbook says what it watches and for which buys, and moves it onto the playbook whose buy it is; no "way in", no "look"; Compounder accumulation names only the buys its triggers carry.
  // 2026-12-09: −659, the playbooks review (words): watching.md is gone (it named a kind of playbook and put a condition on buying a stock on it); what-holds says the run that sees a different trade moves the stock onto the playbook that fits it, the Writer only for a case that needs rewriting; a Review is called a Review (how-a-review-ends.md).
  // 2026-12-09: −17, the playbooks' words say what their triggers do: the pullback names the 50-day, the compounder's give-back is its analyst's sale rule, and the gap and sell-off playbooks' half has no count no agent is sent (the morning sample's index lines).
  // 2026-12-09: +164, which playbook fits now: the morning run reads each watch as it trades today, not through the playbook it was filed under, and moves one its buy has left behind onto the playbook of the analyst's that fits what it is doing now, or leaves it where it is and says why (docs/plans/MISSING_PLAYBOOKS_2026-12-09.md).
  // 2026-12-09: +200, the shared rules say a stock may carry several buys, sales and Reviews at once, and a Review trigger is the line for a setup you are waiting to see (moved from the Writer's own text, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md).
  // 2026-12-09: +110, the work list finishes each stock (its decision and its note) before the next, and the watches are read after every stock started is finished (scored: three morning runs made the right call and ran out of turns before the note).
  // 2026-12-09: +22,869, the reviewers' fixes (#1393, Dave's yes): the analyst's playbooks in full, as the trigger run gets them, in place of the index (+22,266 on the sample's analyst); what-holds says when a trader moves a stock, carries a second buy, adds a Review or only updates the thesis (+490); a watch with no playbook and a Review to bring it back waits, let go only when nothing would ever make a playbook fit (+113).
  // 2026-12-09: +85, rebased onto #1402: the playbooks' words, now read in full by the morning run.
  // 2026-12-09: +192, the Dec 9 playbook reviews' smaller fixes: what-holds says a stock whose call hasn't changed stays on its playbook, and one that ran past its buy gets the buy its new setup needs, or none, never the old buy left standing.
  // 2026-12-09: +594, hub row 1.16-2 (the event dip): the before-an-event playbook, read in full by the morning run, gains its dip buy, a line on reading a dip's news, and calendar days.
  // 2026-12-09: −20, the analyst's Hold Duration setting is gone (Dave's yes): its "Hold style" line leaves the analyst's rules.
  // 2026-12-09: +209, hub row 1.16-8 (change of owner): what-holds says a stock whose setup is a trade on a playbook another analyst runs, and none of yours, belongs with that analyst; a holding moves by a move you propose, a watch is sent to that analyst's Writer by its name and then stopped.
  // 2026-12-10: −1, the tools plan PR 2 (the stable prefix): the analyst's room line leaves the analyst's text for the first message.
  // 2026-12-10: +635, the tools plan PR 7 (training): the rules say how a stock comes (a line, a row, in full) and to read every stock you need in one call (+315); How you write's one line when nothing changed since your last note (ER-90, +103); the morning run reads what its work list needs before its first decision and its watches together in one call, replacing "read down" (+217).
  // 2026-12-10: −10, the PR 7 review: the new paragraph moves to its own file (How a stock comes to you), imported only by the five agents with get_stocks; what counts as nothing new; the trigger run's stock is in full.
  // 2026-12-10: +377, ER-150 review: the sample analyst chose no playbooks, and its brief names the eight it trades (setupsForAnalyst), where it said nothing.
  // 2026-12-12: +111, How you write: say what the app's names mean (a half buy's dollars, what they are half of and why; the floor's price and what it is), traders' slang fails the neighbor test, and say what a company, deal or drug you name is; the opening and the nothing-changed lines shorter (ABBV's waiting buy, Dec 10).
  // 2026-12-11: +594, ER-158: buying.md says a buy taken back or passed on for a reason that lasts has its trigger changed in the same run, to the sign it waits for (AAON re-proposed an hour after its withdrawal).
  // 2026-12-12: +372, ER-160: buying.md says a buy the owner declined comes back when something new makes it worth another look, its note opening with what changed, and a buy isn't bought until it fills (runs wrote "Bought" for buys still waiting, Dec 10).
  // 2026-12-12: +8, one vocabulary: a trade that waits for the owner is a proposal, never a card (How you write, buying.md).
  // 2026-12-12: +56, ER-163: the playbooks' key line says {gapDayHigh} is the high of the gap up the stock's own lines were priced from, else the newest (a holding's gap lines come from the gap its buy was made on).
  // 2026-12-14: +355, reading-stocks.md says a read gives every stock at one depth, a row is the table's fields one a line then the thesis, and how a read picks its stocks (a stock just sold comes in its situation); the morning run's work list has a stock just sold among its situations (−17).
  // 2026-12-14: +153, ER-178: what-holds.md says another analyst's trade is handed over, not dropped, on a shared playbook too.
  // 2026-12-14: +160, ER-181: buying.md says a buy line already true, or so close the next check fires it, is no wait.
  // 2026-12-14: +2, ER-130: How you write's note rule opens with the one-line case (nothing new, even on a repeat fire).
  // 2026-12-15: +136, ER-185: the morning run's work list says a situation stock's row is its read and the company's figures come in full only when the decision rests on them; a watch's read is the table's line.
  // 2026-12-15: +172, ER-158: buying.md says every trigger on your stock is yours to change, whoever wrote it, and leave only the buys you would make; what to wait for adds the report, or a price with the report.
  // 2026-12-16: +75, ER-130: How a review ends says the one line is the note when nothing is new, with "unchanged" as its verdict.
  // 2026-12-17: −198, ER-189 PR E: the run's trades waiting are a get_trades call before it starts (not in this sample, which is the instructions and the first message); the snapshot block and the idle-cash sentence go, and its section is The market.
  // 2026-12-17: +43, ER-189 PR F: the book is the run's get_stocks reads before it starts (not in this sample); its instructions and the research rules say the stock's data is that read.
  // 2026-12-17: +259, ER-189 H, every agent's context its up-front calls: its sentences name the reads made before the first message, and the house rule on them names no block.
  // 2026-12-17: +370, ER-208: the house rules say the trading call (whether, when, how much, where the stop goes) is the agent's, made and said why, inside the owner's settings: a setting that stops a trade gets the best trade inside it, never the setting changed; a size the owner names is theirs.
  // 2026-12-17: +276, How you write says what the agent writes with each tool call as it works (a sentence or two: what it just learned, what it will check next and why, the view it is forming), in the same turn as the call (+356); the morning run's own line to say which stocks and what it is checking goes (−80).
  // 2026-12-17: +289, ER-201: the house rules say a trade you proposed that waits for the owner is a decision already made, like a trigger: kept unless something it didn't weigh came since or it breaks the strategy or its playbook (ORCL, Dec 16: a buy taken back 30 minutes later on the facts its reason had weighed).
  // 2026-12-18: +9, ER-217: the opinion is about 150 to 250 words, its reasoning a short paragraph or two; ER-218: a full read names the whole opinion and the bear case (the bull case is gone).
  // 2026-12-18: +386, ER-230: buying.md opens with what a waiting buy is: the order its trigger already placed, proposed at the price past that trigger's line, judged from that price and what came since (WOR and ORCL, Dec 18: two buys taken back to clear "the same standing order" on no new fact).
  // 2026-12-18: +1,072, ER-226: When the stop doesn't fit the buy says the stop goes where the idea is wrong, at least the playbook's distance under the buy, and half size, never a nearer stop, keeps the dollars small; a closer stop is said why in numbers (+800); buying.md withdraws a waiting buy to move its stop (+162); the compounder's floor line says why it gets room (+110).
  // 2026-12-18: +296, ER-222: the compounder's return test says that where most of a business's capital is goodwill and intangibles from companies it bought, the bar is read on tangible capital, and the return with them says what its purchases earn.
  // 2026-12-18: +261, ER-223: How a review ends says your call is what you would do with the stock, and the same call at a new price leaves the opinion as it is (it shows its date and price; the note gives today's).
  // 2026-12-21: +175, ER-242: the breakout's rules say a stock up 20% within 3 weeks is held 8 weeks, its floor included (its trim's reason no longer does); ER-243: the gap's buy carries its 5% limit in the trigger, not the words.
  // 2026-12-21: +71, ER-244: the sell-off leader's add asks for a day the stock is up 1% or more, in its trigger and its words.
  // 2026-12-21: +154, How you write shows the one-line note beside the paragraph: with nothing new, the whole note is one line.
  // 2026-12-22: +960, ER-261: the outlook has five steps, and outlook.md says what each means: the stock from today's price against the market, not the company.
  // 2026-12-22: +305, ER-263: how long an opinion runs and what it grows with, said once, for a review and the Writer both (how-an-opinion-builds.md).
  // 2026-12-22: +63, ER-257: the morning run's list of what is read for it names its work list's headlines of the last week.
  // 2026-12-23: +111, the morning run: a stock's row and headlines are its read, not read again but for a later price, and a stock whose news wasn't read for it has it read; an opinion may run to about 400 words (−1).
  // 2026-12-26: +54, the flag's high says that on a holding bought out of a flag it is that flag's.
  // 2026-12-29: +1,213, ER-309: buying.md opens with whether it is a buy (is-it-a-buy.md): the stock against each line of what qualifies a buy on its playbook, then what is new since the buy was written, then the order.
  // 2026-12-31: −67, the morning run answers every watch: the two lines that called the quiet ones not today's work are gone.
  // 2027-01-01: +1,623, the compounder playbook in the sample says how to judge a price, and has a buy near the 200-day and a Review under it.
  // 2027-01-01: −3, the before-an-event playbook's dip buy comes off and its words say why.
  // 2027-01-02: +525, the pullback playbook's buy reads a rising 50-day, and its words say which stock is the best of them and what a normal test of the line looks like.
  daily: 50_038,
  // 2026-11-17: −54, the re-set duty no longer points at the deleted Manage line, and the row's playbook_checks is named by its new name.
  // 2026-11-17: +112, the sale's answer says it stays on the morning list while the price is past the line, and fires again only after a close back on the other side.
  // 2026-11-17: +65, step 4 names the triggers written at the fill and a sale's price, and a watch's buy and Stop watching triggers come off by id.
  // 2026-11-18: −422, the trigger run's instructions are one fixed text and its stock, trigger and fire are blocks of the first message (now counted here, its ask included): the ═══ banners, the PATH block, the hard wraps and the decline line (the buy and add situations carry it) go.
  // 2026-11-18: −1, the analyst opens the instructions (the morning run's measurement, #1021) and the situations line says where they are: at the end of the instructions, not the first message.
  // 2026-11-18: −1,023, the tool-call discipline section goes (the ask says it once), three sentences that pointed at a belief field, a type field and a price-only fire are corrected, and the rule on weighing the snapshot and the digests leaves with them.
  // 2026-11-18: −90, the trigger run is no longer told to pass trigger_id: its save is handed the trigger that fired.
  // 2026-11-18: +297, the same three moves (the date line, the house rule, the fence), and the fire said once in the message from the trigger check.
  // 2026-11-18: +23, the fire names its declared action, which the instructions act on.
  // 2026-11-18: −61, the same.
  // 2026-11-18: +99, when the run sells or trims, it makes that call first and its note after (the note becomes the proposal's reason).
  // 2026-11-18: −145, the same: the trigger run's text and its situations name write_note, edit_triggers, sell and add.
  // 2026-11-19: +10, the same section in the trigger run's instructions (+934), and the sample's sale text is its skill, the part for a holding (−924).
  // 2026-11-19: −253, the trigger run can stop watching a stock: the two passages on taking its triggers off for the morning run go.
  // 2026-11-20: +24, the sample stock's line says its outlook is not rated yet.
  // 2026-11-20: +37, the re-set after a blown-through price is a holding's sale and gain triggers'; a fired buy is its skill's.
  // 2026-11-23: tactical -10, the sample row is the one row every opened stock gets: no line on how to get the full row, and its assumptions with it (ROW_FIELDS).
  // 2026-11-24: tactical +3, the sample row's situations read "CODE: the tag" and two situations are renamed (possible sell, review).
  // 2026-11-24: +3,695, the same, and the trigger run anchors its decision on the KPIs and the opinion.
  // 2026-11-24: +615, the same.
  // 2026-11-30: −244, the same, and the trigger run no longer repeats how a review ends (when to rewrite the opinion).
  // 2026-11-30: −92, the line on the row's `said` names what it carries (the principal's notes and declines), not other triggers' fires.
  // 2026-12-01: +31, the same.
  // 2026-12-01: +437, the same.
  // 2026-12-01: +194, the same line in the trigger run's instructions.
  // 2026-12-02: −2,907, unit 5.4: the trigger run's text is its job, what it can do and how the run ends; the decision framework, the KPI section and the step list are gone (the playbook and the situations say them).
  // 2026-12-02: +146, the same text read cold: no shorthand a trader new to the app wouldn't follow.
  // 2026-12-02: +25, the same: the answer to the owner's words is again "what each asks ..., not as a list" (lost in the cold read).
  // 2026-12-02: +327, the sample's fired sale: its review says why we planned to sell there and holds only on evidence the stock should go well higher (expert review 3.2); the codes are named for what fired.
  // 2026-12-03: −4, the sample's fired sale, tightened to fit a flush-day line under the skill's cap: far under the floor on a flush, sell the first bounce (expert review 0.4).
  // 2026-12-03: +5, expert review 2.4: the sample row's stock line names its direction and playbook in plain words.
  // 2026-12-03: +8, expert review 1.11-8, 1.12-8: only the owner lowers a working floor; a declined stop is replaced under today's price; what a review after a fall ends in (each skill cut back under 1,500).
  // 2026-12-03: −21, gap g-style-rules-shared: the sale skill sets the next floor on the playbook's line and sells a flush as the playbook's rules say.
  // 2026-12-04: −133, the owner: after he declines the sale the stop stays; the agent raises it or proposes the sale again, never lowers it.
  // 2026-12-04: +58, g-sizing-ways: the brief's trade size and most in one stock; the buy-fired skill's full or half.
  // 2026-12-04: −20, the sample's bare analyst has no money settings: its brief says "not set" where the $5,000 fallback stood.
  // 2026-12-04: +1,402, the same buying.md.
  // 2026-12-04: −2, expert review 1.2-3: the sample's fired trigger reads in the new words.
  // 2026-12-04: +969, expert review 5.1: the same.
  // 2026-12-04: −14, expert review 4.5: no "trade first" and no complete_run (the run ends with its note); the same clause on a kept trade.
  // 2026-12-04: +283, g-who-moves: the same.
  // 2026-12-05: +38, review of #1259: the house rules add a stock the owner moves to what the owner decides.
  // 2026-12-06: −38, expert review F1-22: a situation is read by its name, never its code (the heading over its skill, the row's tag).
  // 2026-12-06: −9,848, the same rules; the trigger run's own text loses its list of tools and its copy of what a fired trigger is, and the sale and buy skills theirs (F1-19, F1-20).
  // 2026-12-06: +449, second review of the same: the three lessons back in How you write, the opinion sent whole, the Floors line.
  // 2026-12-06: −12, expert review F2-3: the sample's triggers by their short ids.
  // 2026-12-07: +83, expert review F3: How you write's note paragraph says one thought a sentence (a sentence that needs a semicolon is two) and 60 to 90 words in all, since 0 of 16 replay notes fit.
  // 2026-12-07: +44, expert review F3's second read: How you write's example note is four sentences of one thought each, with no semicolon, and its first sentence says what you are doing even when you can't find why it moved.
  // 2026-12-07: −55, the lead's read of #1334: How you write's example note ends on what would change the mind in the business (a weak quarter in its own orders), not a close under the stop or a second report.
  // 2026-12-08: +134, review 1.16 piece 1: Reading a stock says the research's date is in front of the agent, to send a stock back for research when what it knows is out of date for the decision (the stale label dropped, the owner's call).
  // 2026-12-09: +739, expert review 1.16-7: the same import (watching.md).
  // 2026-12-09: +17, Dave's words (a Review trigger, a buy, a setup): watching.md says a stock on the watching playbook waits for a buy, each Review trigger's reason naming the playbook it moves onto (no "way in", no "look").
  // 2026-12-09: −662, the playbooks review (words): watching.md is gone (it named a kind of playbook and put a condition on buying a stock on it); what-holds says the run that sees a different trade moves the stock onto the playbook that fits it, the Writer only for a case that needs rewriting; a Review is called a Review (how-a-review-ends.md).
  // 2026-12-09: +200, the shared rules say a stock may carry several buys, sales and Reviews at once, and a Review trigger is the line for a setup you are waiting to see (moved from the Writer's own text, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md).
  // 2026-12-09: +490, the reviewers' fixes (#1393): what-holds says when a trader moves a stock, carries a second buy beside the first, adds a Review or only updates the thesis.
  // 2026-12-09: +192, the Dec 9 playbook reviews' smaller fixes: the same sentence in what-holds.
  // 2026-12-09: −20, the analyst's Hold Duration setting is gone (Dave's yes): its "Hold style" line leaves the analyst's rules.
  // 2026-12-09: +209, hub row 1.16-8 (change of owner): what-holds says a stock whose setup is a trade on a playbook another analyst runs, and none of yours, belongs with that analyst; a holding moves by a move you propose, a watch is sent to that analyst's Writer by its name and then stopped.
  // 2026-12-10: +577, the tools plan PR 7 (training): the rules' reads (+315) and How you write's one line (+103), as the morning run; the trigger run's stock data is live as of its time, read again only for a later price (+159).
  // 2026-12-10: +206, the PR 7 review: the new paragraph moves to its own file (How a stock comes to you), imported only by the five agents with get_stocks; what counts as nothing new; the trigger run's stock is in full.
  // 2026-12-10: +377, ER-150 review: the sample analyst chose no playbooks, and its brief names the eight it trades (setupsForAnalyst), where it said nothing.
  // 2026-12-11: -7, ER-150 PR 2: a stock with no playbook says "none" on its line, as the stock table's Playbook column does.
  // 2026-12-11: -69, ER-150 item 7: the stock's row is text (rowText), its fields as lines, where it was pretty-printed JSON.
  // 2026-12-11: −55, positions design PR 7b: the sample row no longer says when the watch began; the stock's table line says it (Since).
  // 2026-12-11: +48, the positions design PR 8: the trigger run's first line says its first message has the account as the portfolio snapshot gives it (the sample sends no snapshot).
  // 2026-12-12: +111, How you write: say what the app's names mean (a half buy's dollars, what they are half of and why; the floor's price and what it is), traders' slang fails the neighbor test, and say what a company, deal or drug you name is; the opening and the nothing-changed lines shorter (ABBV's waiting buy, Dec 10).
  // 2026-12-11: +594, ER-158: the same buying.md.
  // 2026-12-12: +372, ER-160: the same buying.md.
  // 2026-12-12: +392, the Possible sell skill says what a lapsed sale is: no proposal waits for the owner, propose it again or set a working floor.
  // 2026-12-12: +8, one vocabulary: a trade that waits for the owner is a proposal, never a card (How you write, buying.md).
  // 2026-12-14: +372, reading-stocks.md says a read gives every stock at one depth, a row is the table's fields one a line then the thesis, and how a read picks its stocks (a stock just sold comes in its situation).
  // 2026-12-14: +79, the trigger run is told its stock comes as its row, and to read it in full when its decision rests on what the row leaves out.
  // 2026-12-14: +153, ER-178: what-holds.md says another analyst's trade is handed over, not dropped, on a shared playbook too.
  // 2026-12-14: +160, ER-181: buying.md says a buy line already true, or so close the next check fires it, is no wait.
  // 2026-12-14: +10, ER-130 (+2): How you write's note rule opens with the one-line case (nothing new, even on a repeat fire). +8, the sample's fired sale: with nothing new, one line.
  // 2026-12-15: +172, ER-158: buying.md says every trigger on your stock is yours to change, whoever wrote it, and leave only the buys you would make; what to wait for adds the report, or a price with the report.
  // 2026-12-15: +58, ER-139: the trigger run's row is its read of the stock (its thesis, its triggers, what happened since its last look), the company's figures in full in the stock's data after it, read again only for a later price; the sentence to read the stock in full when the row leaves something out is gone.
  // 2026-12-16: +75, ER-130: the same How a review ends.
  // 2026-12-17: −28, ER-189 PR E: the trigger run starts from the stock's trades (a get_trades call), not the portfolio snapshot.
  // 2026-12-17: −34, ER-189 PR F: the stock's row is a get_stocks call before the first message (counted here with its call line); its instructions say that read is its read of the stock.
  // 2026-12-17: +139, ER-189 H, every agent's context its up-front calls: the same, and what each situation asks is in its get_stocks read.
  // 2026-12-17: +370, ER-208: the same house rules.
  // 2026-12-17: +318, How you write says what the agent writes with each tool call as it works (a sentence or two: what it just learned, what it will check next and why, the view it is forming), in the same turn as the call (+356); the trigger run's "every turn calls a tool; a turn with only text ends the run" is now said there, and its line is "decide without asking" (−38).
  // 2026-12-17: +289, ER-201: the same house rules.
  // 2026-12-18: +9, the same.
  // 2026-12-18: +35, ER-229 (context): the stock's latest headlines and filings are up-front calls, and its first line names them among its reads.
  // 2026-12-18: +386, ER-230: the same buying.md.
  // 2026-12-18: +962, ER-226: the same two texts through buying.md.
  // 2026-12-18: +261, ER-223: the same How a review ends.
  // 2026-12-21: +154, How you write shows the one-line note beside the paragraph: with nothing new, the whole note is one line.
  // 2026-12-22: +960, ER-261: the outlook has five steps, and outlook.md says what each means: the stock from today's price against the market, not the company.
  // 2026-12-22: +305, ER-263: how long an opinion runs and what it grows with, said once, for a review and the Writer both (how-an-opinion-builds.md).
  // 2026-12-23: −1, an opinion may run to about 400 words.
  // 2026-12-29: +1,213, ER-309: the same whether it is a buy.
  tactical: 21_659,
  // 2026-11-05: +487, the setup prices a view and never decides one; a view you'd look at again is a watch with its review, not a pass; the floor's note says what a close below it means.
  // 2026-11-13: +177, what would prove it wrong is the business, never a stock price, an average, a high or low, or a gap; the belief has no stock price.
  // 2026-11-13: +99, when the first message has what the chat already found, research only what that leaves open.
  // 2026-11-16: +90, the writer writes the buy and the floor as triggers (no entry / target / stop fields), and a watch's floor stops watching it.
  // 2026-11-16: +301, a watch's floor is a STOP_WATCHING trigger on the close that never sells; a watch carries no EXIT.
  // 2026-11-16: +8, the Stop watching line is where the setup is over, with no floor and no distance from the buy; the run that buys names the sale.
  // 2026-11-16: −181, the writer is no longer told the setup rules the save used to check: a buy names a setup, the setup is on the seat's list, a closed window sends the stock to the next setup, a buy stays within the chase limit.
  // 2026-11-17: −1,126, YOUR PLAYBOOKS shows each playbook's watch triggers (the sentence, the trigger as written, its reason) instead of the entry, stop, target, trail and time prose, and the trigger rules point at them.
  // 2026-11-17: −200, the writer is no longer told to write a buy that is true today a few cents above today's price (a buy fires when it is true).
  // 2026-11-17: +114, each price comes from the chart today and a trigger whose price it doesn't have yet is left out; "a view with no buy names no playbook" goes; the Street is its own rule.
  // 2026-11-17: +356, a watch gets its watch triggers, its earnings review and its own reviews, nothing that waits for the buy; the pre-catalyst buys carry "within 70 days before the event date".
  // 2026-11-18: +1,240, the Writer's request measured whole (its first message's date, reason and ask now counted), and its instructions one fixed text: the rules for a recent sale, someone's idea and a promotion are always there, where they printed only when they applied; a stock we own goes to the Holding refresh, whose instructions carry none of a watch's rules.
  // 2026-11-18: +116, the same three moves; its five rule texts are one, its own text one, and its brief its message (the "## Today" line goes).
  // 2026-11-18: −61, the same.
  // 2026-11-18: −2, an analyst with no playbooks gets no playbooks part (it was an empty one, a stray blank line).
  // 2026-11-19: +21, T1: the save writes the playbook's watch triggers and the Writer tailors them after it with edit_triggers; each playbook trigger is one line with its reference, and no JSON.
  // 2026-11-19: +44, the same: a price in the Writer's own trigger is a chart key or a line, and the held refresh moves its sale to a key.
  // 2026-11-19: +40, the same: a view with no buy yet carries its look-again on the save (a report or a day), a price one through edit_triggers.
  // 2026-11-19: +48, the look-again's day is the day after the stock's event date in catalyst_date.
  // 2026-11-24: +3,969, the thesis fields: the research rules say what to read first (the earnings release and the filing) and how each field of the one save is written; How you write says how the opinion is written; Reading a stock; a PASS sends one KPI line or more, what would change its mind.
  // 2026-11-24: +266, a missed KPI and a valuation, in the house rules.
  // 2026-11-30: +130, the same opinion rules, and the save reads plainly (no Step 2, no orchestrator).
  // 2026-12-02: −1,935, expert review 5.5: plain words, no rules code already enforces (a watch's actions, a trigger's shape, the save's refusals); a playbook chosen by what the stock is doing now; the triggers carry out the opinion.
  // 2026-12-02: +292, the same, read cold: no field or tool names, and what each trigger does said in words.
  // 2026-12-03: −16, expert review 2.4: the Writer checks each number against the stock's data (one number per fact, no verdict).
  // 2026-12-03: −54, expert review 1.11-5: a stock's own earnings trigger is a trade, never a second review.
  // 2026-12-03: −276, expert review 5.5-12 and g-kpi-dropped: the promotion paragraph leaves writer.md for the stock's situations (the promoted skill), and research-rules' KPI line says a refresh keeps, strikes or adds each KPI.
  // 2026-12-03: −80, gap g-style-rules-shared: each playbook carries its rules under its Needs; research-rules leaves the outlook and the compounder's heads-up to the playbooks.
  // 2026-12-04: −32, g-sizing-ways: the brief's trade size and most in one stock; research rules say the buying run picks full or half.
  // 2026-12-04: −20, the sample's bare analyst has no money settings: its brief says "not set" where the $5,000 fallback stood.
  // 2026-12-04: −132, expert review 1.2-7: research rules no longer teach a trigger on the earnings result (the measure is gone).
  // 2026-12-04: +339, expert review 5.1: the same house rules; the research rules import the opinion's rules and how conviction is earned, and lose the Street-target hurdle, "a beat alone is never a buy" and the report-trigger syntax.
  // 2026-12-04: −20, expert review 4.5: the writing rules no longer name the run summary's lines.
  // 2026-12-05: +38, review of #1259: the house rules add a stock the owner moves to what the owner decides.
  // 2026-12-05: +398, gap g-day-only-buy-lines: a buy on a report goes on a line the report day drew, not a % move from yesterday's close.
  // 2026-12-06: −8,668, the same rules; the research rules' list of what to save is the fields' (F1-7), sizing leaves them (F1-8), and the buy after a report is its two playbooks' own rule (F1-35).
  // 2026-12-06: +449, second review of the same: the earnings-trigger rule stays in the research rules, which the Holding refresh reads too (+242), and the Writer's own text says a report look only where the account has none (−188); the three lessons back in How you write (+317); the Floors line (+78).
  // 2026-12-07: +83, expert review F3: How you write's note paragraph says one thought a sentence (a sentence that needs a semicolon is two) and 60 to 90 words in all, since 0 of 16 replay notes fit.
  // 2026-12-07: +234, expert review F3's second read: How you write's example note is four sentences of one thought each, with no semicolon, and its first sentence says what you are doing even when you can't find why it moved (+44); the Writer tells a Need about the business (met to name a playbook) from one about the chart, the market or the calendar (what its buy line waits for) (+190).
  // 2026-12-07: −55, the lead's read of #1334: How you write's example note ends on what would change the mind in the business (a weak quarter in its own orders), not a close under the stop or a second report.
  // 2026-12-08: +134, review 1.16 piece 1: Reading a stock says the research's date is in front of the agent, to send a stock back for research when what it knows is out of date for the decision (the stale label dropped, the owner's call).
  // 2026-12-09: +255, expert review 1.16-7: a stock that fits the watching playbook but gives no way in today is named under it, whose own lines stay looks; "what qualifies" in place of the Needs line.
  // 2026-12-09: +43, Dave's words (a Review trigger, a buy, a setup): a stock that fits the watching playbook but gives no buy today waits there until one of its Review triggers finds a buy starting; the Review trigger that brings the stock back is still put on.
  // 2026-12-09: +41, Dave's call (no carve-out for one kind of playbook): a Review trigger at the price you would buy is a buy you didn't write, for every playbook; when you don't know yet which buy the stock will give, a Review trigger whose reason says what you are waiting to see.
  // 2026-12-09: −178, the playbooks review (words): the Writer names the playbook whose setup is forming on the chart today, even when its buy is still ahead, a broader one when no single setup is forming, or two could; its Reviews are called Reviews, not looks.
  // 2026-12-09: −61, Dave's yes (the four watching playbooks deleted): the Writer's "a broader one when no single setup is forming, or two could" goes; the playbook ids the tools take lose the four.
  // 2026-12-09: +64, the shared rules say a stock may carry several buys, sales and Reviews at once, and a Review trigger is the line for a setup you are waiting to see (moved from the Writer's own text, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md) (+200 in the rules, −136 out of the Writer's text).
  // 2026-12-09: −20, the analyst's Hold Duration setting is gone (Dave's yes): its "Hold style" line leaves the analyst's rules.
  // 2026-12-10: +418, the tools plan PR 7 (training): the rules' reads (+315) and How you write's one line (+103).
  // 2026-12-10: −272, the PR 7 review: the new paragraph moves to its own file (How a stock comes to you), imported only by the five agents with get_stocks; what counts as nothing new; the trigger run's stock is in full (the Writer no longer gets it).
  // 2026-12-10: +140, ER-149 (one loop): a refresh sends what changed; the save's reply lists the triggers, tailored in the same run.
  // 2026-12-10: −9, ER-149 change 5 (training): the ask is "Research the stock, then call submit_thesis." (no research note).
  // 2026-12-10: +377, ER-150 review: the sample analyst chose no playbooks, and its brief names the eight it trades (setupsForAnalyst), where it said nothing.
  // 2026-12-12: +111, How you write: say what the app's names mean (a half buy's dollars, what they are half of and why; the floor's price and what it is), traders' slang fails the neighbor test, and say what a company, deal or drug you name is; the opening and the nothing-changed lines shorter (ABBV's waiting buy, Dec 10).
  // 2026-12-12: +4, one vocabulary: a trade that waits for the owner is a proposal, never a card (How you write).
  // 2026-12-14: +2, ER-130: How you write's note rule opens with the one-line case (nothing new, even on a repeat fire).
  // 2026-12-16: +126, ER-196: after the save and its triggers, the run ends with a sentence or two, not the thesis written out again.
  // 2026-12-17: +31, ER-189 PR F: the research rules say the stock's data is the get_stocks read made before the first message.
  // 2026-12-17: +167, ER-189 H, every agent's context its up-front calls: the same, its analyst and playbooks are its reads.
  // 2026-12-17: +370, ER-208: the same house rules.
  // 2026-12-17: +356, How you write says what the agent writes with each tool call as it works (a sentence or two: what it just learned, what it will check next and why, the view it is forming), in the same turn as the call.
  // 2026-12-17: +289, ER-201: the same house rules.
  // 2026-12-18: −238, ER-217 to ER-221: the opinion 150 to 250 words, the bull case gone, the bear case two or three risks no KPI watches, a refresh sends only the fields that changed, and the ER-196 sentence and "if they fit, say so in one line" leave the instructions for the save's reply.
  // 2026-12-21: +154, How you write shows the one-line note beside the paragraph: with nothing new, the whole note is one line.
  // 2026-12-22: +995, ER-261: the opinion's rules import outlook.md, what each of the outlook's five steps means.
  // 2026-12-22: +283, ER-263: how long an opinion runs and what it grows with, said once, for a review and the Writer both (how-an-opinion-builds.md).
  // 2026-12-23: +180, a business that fails a test its analyst's strategy sets is a pass, and a chart, a market, a calendar or an unchecked test is a view that waits; an opinion may run to about 400 words.
  writer: 17_812,
  // 2026-11-05: +377, discovery's dispatch step sends the chat's notes and, for someone's thesis, the post itself (research_notes, idea_source).
  // 2026-11-06: +76, "(PASS with status WATCHING is for a stock you haven't formed a view on yet)" in discovery's watch step.
  // 2026-11-14: +156, the approval schema: a trigger's proposal has no expiresAt, stays open or is WITHDRAWN on the close, and keeps its proposedPrice.
  // 2026-11-16: +1, the same situation texts.
  // 2026-11-18: −331, the chat's instructions are one fixed text for both scopes and the pinned analyst's id, fence and watchlist are a block that ends them (its scope): the ═══ banners go; the whole-book paragraph, once only at the portfolio level, is in every run's text.
  // 2026-11-18: −67, the house rule and the analyst's fence; the scope block, the money block and the book leave the instructions (the book rides on your newest message).
  // 2026-11-18: −61, the same.
  // 2026-11-18: +68, the pinned analyst's name and id open its analyst text, as the scope block's first line did.
  // 2026-11-18: −283, the same, and pass_on_stock and read_database off the chat (#1047's chat lines).
  // 2026-11-19: −850, the send's own fields: a brief (why this stock, what was found, whose idea, its own view) and a source link; the mode, thesis id, reason, notes, setup and screen row examples go.
  // 2026-11-19: −181, a soft watch is watch_stock with its look-again, and record_thesis leaves the text with the menu.
  // 2026-11-19: −51, #1060: a pass no longer needs the chat pinned (not recorded then; main measured 34,173).
  // 2026-11-19: +26, watch_stock's look-again is the price, the next report or the event's date.
  // 2026-11-20: +104, set_conviction changes the outlook too.
  // 2026-11-23: +1, the Daily Run is at 10 AM.
  // 2026-11-24: +3,060, the same How you write and Reading a stock, and the chat's lines name the KPIs and the opinion.
  // 2026-11-24: +266, the same.
  // 2026-11-30: +108, the opinion has a length (300 to 450 words) and says each thing once; the chat's old words (invalidation, target) go.
  // 2026-12-03: −19,679, unit 5.2: the chat's text is its job as the owner's advisor (a call moves only on a new fact, the whole book with every trade, a sale judged against the plan made at the buy, the plan in a panic); the app's database, job names and the step-by-step routine for a pasted list are gone.
  // 2026-12-04: +81, g-sizing-ways: the brief's trade size and most in one stock; place_trade buys the trade size, in full unless half is picked.
  // 2026-12-04: −1,537, expert review 5.1: the opinion's rules leave the house rules (chat writes no opinion); the house rules' new lines.
  // 2026-12-04: −41, expert review 4.4: the record is the stock's Activity (list_runs, read_run and read_accuracy_reports are gone); news is the web search, before a declined sale too.
  // 2026-12-04: −20, expert review 4.5: the same.
  // 2026-12-05: +38, review of #1259: the house rules add a stock the owner moves to what the owner decides.
  // 2026-12-05: +57, expert review 1.14-6: the snapshot gives the industry and sector shares; half the money in stocks that fall together.
  // 2026-12-06: −5,458, the same rules; the paragraph on a fired sale keeps what is the chat's (F1-19), and call formats and limits are their tools' words.
  // 2026-12-06: +395, second review of the same: the three lessons back in How you write (+317) and the Floors line (+78).
  // 2026-12-07: +83, expert review F3: How you write's note paragraph says one thought a sentence (a sentence that needs a semicolon is two) and 60 to 90 words in all, since 0 of 16 replay notes fit.
  // 2026-12-07: +44, expert review F3's second read: How you write's example note is four sentences of one thought each, with no semicolon, and its first sentence says what you are doing even when you can't find why it moved.
  // 2026-12-07: −55, the lead's read of #1334: How you write's example note ends on what would change the mind in the business (a weak quarter in its own orders), not a close under the stop or a second report.
  // 2026-12-08: +20, review 5.9-4: the chat's list of where new names come from says a screen of every stock by its numbers (`screen_stocks`) in place of one playbook's screen (`run_screen`, deleted).
  // 2026-12-08: +134, review 1.16 piece 1: Reading a stock says the research's date is in front of the agent, to send a stock back for research when what it knows is out of date for the decision (the stale label dropped, the owner's call).
  // 2026-12-09: −5, the playbooks review (words): its look-again is a Review.
  // 2026-12-09: +200, the shared rules say a stock may carry several buys, sales and Reviews at once, and a Review trigger is the line for a setup you are waiting to see (moved from the Writer's own text, docs/plans/MISSING_PLAYBOOKS_2026-12-09.md).
  // 2026-12-09: +1,356, the Dec 9 playbook reviews' smaller fixes: chat imports what-holds, the words every analyst run reads on moving a stock between playbooks (+1,164), with its new sentence on the same call and a stock that ran past its buy (+192).
  // 2026-12-09: −20, the analyst's Hold Duration setting is gone (Dave's yes): its "Hold style" line leaves the analyst's rules.
  // 2026-12-09: +209, hub row 1.16-8 (change of owner): what-holds says a stock whose setup is a trade on a playbook another analyst runs, and none of yours, belongs with that analyst; a holding moves by a move you propose, a watch is sent to that analyst's Writer by its name and then stopped.
  // 2026-12-09: +700, ER-107: chat saves the owner's decision on a stock we hold or watch as their note (what they decided and the reason they gave, after chat's advice), and never offers to approve or decline a trade.
  // 2026-12-10: +12, the tools plan PR 3: chat reads a stock's reports in get_stock_data (get_earnings_data is folded in).
  // 2026-12-10: +14, the tools plan PR 5: chat.md says what we own is in Market and portfolio, on each message (get_portfolio_context is deleted).
  // 2026-12-10: +418, the tools plan PR 7 (training): the same.
  // 2026-12-10: +185, the PR 7 review: the new paragraph moves to its own file (How a stock comes to you), imported only by the five agents with get_stocks; what counts as nothing new; the trigger run's stock is in full.
  // 2026-12-10: +314, ER-150 review: the pinned analyst's brief names the eight playbooks it trades (+377) and its id in its heading, where the chat's own scope heading stood (−63).
  // 2026-12-10: −52, ER-150 PR 1: chat names get_stocks for a price, a stock's reports, today's movers, the screen and the calendar (four tools become one).
  // 2026-12-11: +27, ER-150 PR 3: the chat's instructions name get_trades for the queue and, at stage CLOSED, the record; the queue's line says what a waiting sale would realize, its reason at full.
  // 2026-12-11: +6, ER-150 PR 3: the chat's instructions name get_trades for the queue and, at stage CLOSED, the record.
  // 2026-12-11: +11, ER-150 PR 1 final review: chat.md says the last session's movers, what get_stocks now reads.
  // 2026-12-10: +50, ER-150 review: at the portfolio level the chat's text says the analysts end its instructions and the stock table rides on each message, where it said to start with list_analysts.
  // 2026-12-11: +75, held positions: chat.md finds what we own, and each holding's shares, value and gain, in the Held rows on each message (the snapshot lists no holding since ER-150 PR 5).
  // 2026-12-11: +97, held positions review: pinned, the Held rows are the analyst's; the portfolio snapshot names every holding by its industry.
  // 2026-12-11: +142, positions design PR 4: the record is get_positions (open or sold, totals by analyst or playbook), a position's own trades get_trades by its id.
  // 2026-12-11: +123, positions design PR 6: pinned, the chat reads across every analyst, and trades and edits only the pinned one's stocks.
  // 2026-12-12: +111, How you write: say what the app's names mean (a half buy's dollars, what they are half of and why; the floor's price and what it is), traders' slang fails the neighbor test, and say what a company, deal or drug you name is; the opening and the nothing-changed lines shorter (ABBV's waiting buy, Dec 10).
  // 2026-12-12: +20, one vocabulary: a trade that waits for the owner is a proposal, never a card (How you write, chat.md).
  // 2026-12-14: +372, reading-stocks.md says a read gives every stock at one depth, a row is the table's fields one a line then the thesis, and how a read picks its stocks (a stock just sold comes in its situation).
  // 2026-12-14: +153, ER-178: what-holds.md says another analyst's trade is handed over, not dropped, on a shared playbook too.
  // 2026-12-14: +2, ER-130: How you write's note rule opens with the one-line case (nothing new, even on a repeat fire).
  // 2026-12-17: +47, ER-189 PR E: get_positions is the account and the sold positions; a stock we hold is its get_stocks row.
  // 2026-12-17: −696, ER-189 H, every agent's context its up-front calls: the chat's analysts are its get_analysts read before each message, not its text.
  // 2026-12-17: +1,318, ER-208: the same house rules (+370); the chat imports how a buy's stop is weighed when it doesn't fit, the trigger run's own text (+930); its opening is the owner's stock expert, who leads a trading question with its call, and the hand-backs ("leave the decision with them", "leave the choice to them", ask what they want with a waiting trade) go (+18).
  // 2026-12-17: +356, How you write says what the agent writes with each tool call as it works (a sentence or two: what it just learned, what it will check next and why, the view it is forming), in the same turn as the call.
  // 2026-12-17: +289, ER-201: the same house rules.
  // 2026-12-18: +62, ER-217: the opinion is about 150 to 250 words, its reasoning a short paragraph or two (the shared opinion rules).
  // 2026-12-18: +800, ER-226: the same When the stop doesn't fit the buy.
  // 2026-12-21: +154, How you write shows the one-line note beside the paragraph: with nothing new, the whole note is one line.
  // 2026-12-22: +995, ER-261: the opinion's rules import outlook.md, what each of the outlook's five steps means.
  // 2026-12-22: +264, ER-263: how long an opinion runs and what it grows with, said once, for a review and the Writer both (how-an-opinion-builds.md).
  // 2026-12-23: +4, an opinion may run to about 400 words, its reasoning in two or three short paragraphs.
  // 2026-12-29: +1,916, ER-309: the same whether it is a buy; asked about a waiting trade, the chat reads the stock and its playbook first, and knows every number on the owner's order ticket is his to change (+703).
  chat: 25_374,
};

/**
 * The tool definitions each agent sends, by size: every tool on its list,
 * description plus the JSON schema the SDK builds from it. They are bigger
 * than the texts (docs/plans/AGENT_ARCHITECTURE.md, 2.4), and they change
 * by accident just as easily.
 */
const RECORDED_TOOLS: Record<string, number> = {
  // 2026-11-03, on main + #909 + #911 + #912: +100 each from #911's get_stocks text, +513 from update_thesis's verdict fields.
  // 2026-11-04: −107 / −96 / −480, the first-sentence rule restated in five note fields now lives in the voice rules alone.
  // 2026-11-05: +136 / +136 / +450, stop_basis says what a close below the floor means for the belief, and a PASS is not a view you'd look at again (thesis-fields.ts; the chat also has dispatch's setup line).
  // 2026-11-05: +1,078 each for dispatch's research_notes and idea_source; the chat's net −493 also drops twitter_search (−1,571), which never returned anything.
  // 2026-11-06: +77 on the chat, the same clause on record_thesis's status field; +214 each, get_stocks says the row's fields follow the situation.
  // 2026-11-12: −23 each, get_portfolio_context no longer carries the digest (the Market and portfolio block does).
  // 2026-11-12: +34 each, get_market_context names the Nasdaq 100 (QQQ) beside the S&P 500 (lib/market-data/market-numbers.ts).
  // 2026-11-14: +87 each, get_portfolio_context names the day's move, the value, day and lifetime, and that they are the portfolio snapshot's.
  // 2026-11-16: +69 each, update_thesis says an empty level stays as it is and a level is removed by id in remove_trigger_ids.
  // 2026-11-16: −1,332 / −1,219, the entry / target / stop fields and their reasons leave update_thesis; a level is a trigger edit by id.
  // 2026-11-16: +669 each, place_trade takes sell_if_below and sell_reason (the holding's sale comes with the buy), and the trigger action says EXIT is a holding's and STOP_WATCHING a watch's.
  // 2026-11-16: +17, a watch's lines are its buy and its Stop watching line (update_thesis's ARCHIVED words); the triggers, not a floor, hold the price.
  // 2026-11-17: +6,201 each, place_trade's triggers_with_buy takes the playbook's other triggers that come with the buy, in the trigger shape (+5,667), and a trigger may say it is one of the playbook's watch triggers (playbook, on record_thesis and update_thesis).
  // 2026-11-17: +8 each, place_trade names the row's playbook_checks (was setup_lines).
  // 2026-11-17: −576 each, the trigger shape has no "any" and no group inside a group (one "all" level), on record_thesis, update_thesis and triggers_with_buy.
  // 2026-11-17: +239 / +224, triggers_with_buy takes a trim's size and a wait, and the field and library texts say playbook.
  // 2026-11-17: −114 each, triggers_with_buy takes no wait: there are no waits.
  // 2026-11-17: +14 each, an edit's "close" is for a typed price or an average.
  // 2026-11-18: −377 each, get_stocks no longer offers include_research (the read stopped sending the research sections).
  // 2026-11-18: −432 each, place_trade takes no company, exchange or price: the tool reads the live quote, and the other two it never read.
  // 2026-11-18: −5,706 each, place_trade takes no triggers_with_buy: the fill writes the playbook's triggers that come with the buy, from the chart and the buy.
  // 2026-11-18: −869, the action tools one job each: update_thesis, manage_position and close_position become write_note, edit_triggers, set_conviction, set_catalyst_date, stop_watching, watch_again, sell and add; the trigger shape is sent once, on edit_triggers, each removal with its reason; a note has no length cap.
  // 2026-11-19: +585 each, T1: edit_triggers takes one of the stock's playbook triggers by its reference, and a chart key in a price or a move; its own trigger has no playbook mark.
  // 2026-11-19: +78 each, T2: place_trade's sell price is optional; left out, code prices the playbook's floor from the chart.
  // 2026-11-19: −2,157 each, send to the Writer takes the stock, a brief and a source link: code finds the thesis by the stock, and the Writer picks the playbook (−2,231 on the trigger run, whose stock is code's).
  // 2026-11-19: +1,230 each, edit_triggers says what each direction of `is` fires on, from the measure catalog.
  // 2026-11-19: +72 each, get_stocks says the morning run's own list carries the situations' texts and every other read their names.
  // 2026-11-19: +168 each, edit_triggers takes the news note measure (watch "note": the Market Reviewer's high note on the stock).
  // 2026-11-20: −5 each, get_stocks says a row's `said` is the last 3 reviews, 3 news notes, 3 of the owner's notes and the last decline.
  // 2026-11-20: +61 on each, get_stocks says every stock is a line of the `stocks` table.
  // 2026-11-23: -151 on each, get_stocks's description says one row, with include_research for the bull and bear cases.
  // 2026-11-24: +86, write_note and set_conviction take the opinion with a verdict, the KPIs' words, and get_stocks names the row's opinion and KPIs.
  // 2026-11-24: +72, the verdict's BROKEN: a missed KPI breaks the belief only when the business no longer does what it says.
  // 2026-11-30: −100, write_note's opinion says what the save takes, get_portfolio_context sends no thesis text, and wait_for_thesis_refresh returns the new fields.
  // 2026-12-01: −293, verdict_line goes from write_note, and its opinion no longer says what the save keeps out.
  // 2026-12-01: +343, withdraw_trade (one card per stock).
  // 2026-12-02: +945, review 4.2: edit_triggers prices from the chart on every agent run (its keys and the edit's `price`), says its reply ends with the stock's triggers against the price, and the reason, fire-mode and add words.
  // 2026-12-02: +269, the same text in plain words (the fire-mode, reason and add descriptions, the tool description).
  // 2026-12-02: +421, review 2.1: get_stocks says a trigger with a price gets its price today and its distance, when a watch began, and the plain company and inherited-rules sentence.
  // 2026-12-03: −212, sell has no belief_survived: every sale gets the Just sold look.
  // 2026-12-03: +560, expert review 4.1: place_trade says it buys a stock we don't own (long or short from its research, no direction field) and points to add; the trigger action field says what each action does and which stock it is for.
  // 2026-12-03: +29 each, expert review 2.4: get_stock_data says its market cap and P/E are the live price's, and it gives no chart verdict.
  // 2026-12-03: +244 each, expert review 1.8: edit_triggers' date measure takes a window's near end (settings.until), with its description.
  // 2026-12-03: +45 each, expert review 1.6: the drift's new keys ({reportDayMid}, {reportDayLow}, {twiceRisk}) in edit_triggers.
  // 2026-12-03: +6 each, expert review 1.3: the chart keys edit_triggers lists name {pivotExpected} (20% above the pivot) and no longer {riskPct}.
  // 2026-12-03: −66, expert review 1.9c–f: four playbooks deleted, so the playbook ids the tools take are eight.
  // 2026-12-03: +17 each, expert review 1.9a: the chart keys edit_triggers lists name {flagHighChase} (5% above the flag's high).
  // 2026-12-03: +76 each, get_stocks' limit says every stock in a situation is returned and the limit cuts only the quiet ones.
  // 2026-12-03: +128, expert review 1.11-4 and 1.12-5: the % move can be read at the high since we bought (`at`), and a price can be our entry.
  // 2026-12-03: +69, expert review 1.12-1: place_trade's sell_if_below says leave it out for the playbook's line or the widest stop.
  // 2026-12-03: +567, g-edit-condition: edit_triggers' edit takes a new condition (the add's Condition, by reference).
  // 2026-12-03: +289 each, expert review 5.5-12: set_catalyst_date's date is one the company or a regulator set; a window it guides to is not a date.
  // 2026-12-03: +405 each, expert review g-pullback-rising: the trend measure (an average rising or falling) joins the conditions.
  // 2026-12-03: −18 each, expert review 1.9b: the insider-buying playbook leaves the playbook list.
  // 2026-12-04: +430, g-sizing-ways: place_trade's size (full or half) replaces sizing by risk; add and place_trade describe the trade size.
  // 2026-12-04: −4 each, TD-5: complete_run says "Close out the run", not "Mark the run complete" (the runner sets the status).
  // 2026-12-04: +648 / +266 / +517, expert review 4.3: an event date is never the next report (the field and set_catalyst_date, which also names its answer), a note's line id is never a trigger's, stop_watching's reason is the closing note, watch_again takes off every line that needs a position.
  // 2026-12-04: −505, expert review 1.2: the RSI and earnings-result measures leave the conditions; a % move can wait for the close; days after the buy are trading days with a far end; the words a trader says.
  // 2026-12-04: −45 each, expert review 5.1-5: the opinion field no longer points at a section of the instructions.
  // 2026-12-04: +969, expert review 4.4: get_earnings_data gives each report's move; get_stock_data (a fresh quote before a trade, or a stock with no row) and get_stocks say what the row already carries; the market context and the catalyst calendar say what they lack.
  // 2026-12-04: −2,748, expert review 4.5: record_run_summary is deleted; complete_run says it checks the work list; the wait tool says "still working" and how a Writer ended.
  // 2026-12-04: +1,363, g-who-moves: propose_move (a move to another analyst, a card for the owner); dispatch_thesis_research's brief may ask for a new playbook; edit_triggers' playbook switches a holding's lines.
  // 2026-12-04: +64, review of #1246: propose_move says a move never replaces a trade.
  // 2026-12-04: +247 each, g-look-on-a-day: the date-count measure's On (a named day, settings.date) in edit_triggers.
  // 2026-12-04, review of g-look-on-a-day: +55, the On choice says to name the day after an investor day or a conference.
  // 2026-12-04: −153, g-horizons: get_stocks loses its horizon filter.
  // 2026-12-05: +163, review of #1259: the house rules add a stock the owner moves (+38); edit_triggers' playbook says what a holding's means, and when NONE (+125).
  // 2026-12-04: −255, expert review 5.3-5: complete_run is deleted (its check is the runner's).
  // 2026-12-05: −2,671, expert review 5.3-9: get_stocks and get_sec_filings say what they do in a few lines; edit_triggers names the owner's stop setting as Settings does. get_portfolio_context and get_market_context leave the morning run (5.3-6).
  // 2026-12-05: +179, expert review 5.3-8: get_stocks reads an Activity line whole by its id (note_ids).
  // 2026-12-05: +174, a trigger the owner set stays his (#1277): edit_triggers says an agent may only tighten his stop.
  // 2026-12-05: +189, expert review 1.15 (g-group-turn-measure): edit_triggers can watch a higher low ("higher_low").
  // 2026-12-05: +567, expert review 1.15 (g-group-turn-measure): edit_triggers can watch the group's fund against its average ("fund").
  // 2026-12-05: expert review 1.15: the playbook list in the tools' fields names SECTOR_SELLOFF_LEADER.
  // 2026-12-06: −70, expert review F1-1: edit_triggers' news-note measure takes no value (its branch said `value` of an empty list, which no agent could write).
  // 2026-12-06: expert review F1, −832 (the tools' words): edit_triggers says what each measure with no directions watches and its unit (F1-2), its refusals in two sentences, and what an action and On fire mean once, on the trigger added; write_note's verdict and conviction point at How a review ends for what it already says; web_search, wait_for_thesis_refresh and set_catalyst_date lose a vendor's name, database words and a 400-character date pattern.
  // 2026-12-06: +78, expert review F1 (each fact once): edit_triggers says when the higher low and the review clock hold; its example names a playbook as the tools take it.
  // 2026-12-06: +106, second review of expert review F1-29: edit_triggers says a holding's playbook switch replies with the new playbook (its rules and its lines for a holding).
  // 2026-12-06: −523, expert review F1's second read: edit_triggers no longer says the owner's stop setting (a line among the analyst's rules, F1-21); place_trade's floor field loses its rule on where a stop sits (buying.md says it); write_note's conviction no longer defines HIGH, MEDIUM and LOW (conviction.md does, F1-17).
  // 2026-12-06: +16, second review of the same: edit_triggers says when an agent may raise the owner's stop by the setting's own meaning (while the owner's setting keeps floors from going down).
  // 2026-12-06: −4,499, expert review F2-1 and F2-2: edit_triggers' condition is one form with one line per measure, where it had a branch for each of 14; adding and changing share their names (condition, action, fire_mode, reason) and an edit one `value`; each action and fire mode is said once, as a definition.
  // 2026-12-07: +93, expert review F2-6's second read: update_thesis and edit_triggers say a holding may also keep its playbook's failure line, a sale on the close, beside its floor.
  // 2026-12-07: +279, expert review F3 (g-trail-refused): edit_triggers' % move says which line takes which direction, and its `variable` and `settings.at` fields say what they hold (a trail is variable "peak").
  // 2026-12-07: −9, tracker note-tool-takes-ticker: a run's write_note names the stock by its ticker; code finds its thesis.
  // 2026-12-08: −4, expert review 5.10-6: stop_watching says the stock shows as Stopped watching with the reason as its closing note.
  // 2026-12-09: +191, expert review 1.16-4: the playbook ids the tools take gain the four watching playbooks, and a % move can be down from the 20-day high.
  // 2026-12-09: +315, expert review 1.16-5: edit_triggers' setup_id says what naming another playbook does on a watch (the move).
  // 2026-12-09: +961, expert review 1.16-6: the morning run has read_knowledge_library, a playbook in full on demand, the same one text, read before a buy on it or a move onto it.
  // 2026-12-09: +9, Dave's call (the ways field goes): edit_triggers' setup_id says a move puts on what prices and leaves the rest off, naming which and why, as the Writer's save does.
  // 2026-12-09: -112, Dave's call (no kinds of playbook): edit_triggers' setup_id says the move with no kinds (-112).
  // 2026-12-09: -7, the review after #1389: edit_triggers' repeat measure says what it counts, not "a review", since it takes any action.
  // 2026-12-09: +4, the playbooks review (words): thesis_fields' conviction says "How a review ends" and "the last review".
  // 2026-12-09: −126, Dave's yes (the four watching playbooks deleted): the playbook ids the tools take lose the four.
  // 2026-12-09: +130, playbook review §8 item 1 (Dave's yes): the trigger add field says buys at prices stack and a second floor or upside sale replaces the first.
  // 2026-12-09: −47, Dec 9's two expert reviews (the owner's yes): the trigger add field says triggers stack, one floor, one sale on the close and one upside sale, and an exact twin changes the one there.
  // 2026-12-09: +65, the reviewers' fixes (#1393): propose_move says a playbook switch within the same analyst is the run that sees the stock, not the Writer.
  // 2026-12-09: +212, hub row 1.16-8 (change of owner): dispatch_thesis_research takes the analyst on every run, by its name as the other analysts in the book list it, to hand a stock to the analyst whose trade it is (it was the unpinned chat's and the Portfolio Manager's only).
  // 2026-12-10: −17, the tools plan PR 2: get_stocks has one schema for every agent (tickers, ids, status, analyst, since, detail as line, row or full, note_ids, limit); include_research, include_history, history_limit and actionable | book are gone.
  // 2026-12-10: +291, the tools plan PR 3: get_stock_data reads up to 10 stocks (tickers, since) with their reports, get_earnings_data is gone, get_sec_filings takes symbols only and finds a phrase in each stock's newest filing of a form.
  // 2026-12-10: −1,353, the tools plan PR 5: read_knowledge_library leaves the list (its playbooks are up front in full); edit_triggers' schema is anyOf only, its chart keys said once and the line list on variable left to each measure.
  // 2026-12-10: −61, the tools plan PR 7 (training): write_note's note field points at How you write and no longer lists a note's parts (ER-90).
  // 2026-12-10: +35, the PR 7 review: get_stocks reads several stocks in full a call; get_stock_data names a later price, not a fresh quote.
  // 2026-12-10: −643, ER-132 (Dave's call): web_search is the model's own search, no longer our Perplexity tool's definition.
  // 2026-12-10: +125, ER-89: edit_triggers' condition takes the day's move against its group (group_move), one line.
  // 2026-12-11: −23, ER-150 PR 1's review: get_stocks' full depth no longer names the playbook's checks, which PR 1 deleted.
  // 2026-12-10: +4,112, ER-150 PR 1: get_stock_data is get_stocks, any stock a row each with the screen's filters (their column list), or up to 10 in full.
  // 2026-12-11: +892, ER-150 PR 2: get_stocks reads a part of the list (playbook, situation, sort_by and sort).
  // 2026-12-11: −9, ER-150 PR 4: wait_for_thesis_refresh's run id is the one dispatch_thesis_research's reply gave, not a data field.
  // 2026-12-11: −35, ER-150 PR 5 review: get_stocks' detail and description no longer name the raw log, which full no longer has.
  // 2026-12-11: −18, ER-150 PR 1 review: get_stocks no longer searches today's movers in the session.
  // 2026-12-11: +34, ER-150 item 7: get_stocks says each row comes beside its stock table line and chart line, which it no longer carries.
  // 2026-12-11: −15, positions design PR 7: get_stocks sorts by the day's move or the one since the status began (since), one Since in the table.
  // 2026-12-11: +67, positions design PR 7b: get_stocks says a row comes beside its table line, which carries the position, the move since its status began and the triggers; the row says the floor and what it risks.
  // 2026-12-12: +103, positions design PR 7c: get_stocks says a passed or retired thesis is a line of the one table (its Status how and why it ended, its Since the move since, a sold one's Position its sale), newest ended first.
  // 2026-12-12: +223 each, edit_triggers says that in the owner's chat a change his setting keeps for him asks him to approve it: make the call (a chat that had seen the old refusal told him to use the sheet).
  // 2026-12-12: +4, one vocabulary: a trade that waits for the owner is a proposal, never a card (propose_move).
  // 2026-12-14: +70, one list per read: get_stocks says detail is every stock's depth, a row read is a block a stock, and what each situation in the read asks comes once.
  // 2026-12-14: +131, get_stocks' status takes SOLD, DROPPED and REPLACED alone, and says why a stock ended is in its opinion and notes, not its Status.
  // 2026-12-14: +59, get_stocks says a stock just sold that no run has answered is in the just sold situation at its retired status (its side list is gone).
  // 2026-12-14: −9, get_stocks by name defaults to a row: its description no longer says a read by ticker is in full.
  // 2026-12-17: −173, ER-189 PR A: get_theses folds into get_stocks; the calendar tool goes.
  // 2026-12-17: +2,228, ER-189 #1571, #1572 and H: get_analysts and get_playbooks join the list, and get_stocks says the stock table is read before the first message.
  // 2026-12-17: +38, ER-204: get_news says its default window, the close before the last session, in its description and on `since`.
  // 2026-12-18: +18, ER-218: get_stocks' full depth names the whole opinion and the bear case, not the bull case.
  // 2026-12-19: +60, ER-237: a look's write_note requires its verdict, one of the four (five notes refused for leaving it out, Dec 14–18).
  // 2026-12-19: +37, ER-238 review: get_stocks' row says a block's cells and the floor as #1619 (ER-236) leaves them (the floor on its own trigger's line).
  // 2026-12-21: +19, ER-243: the chart keys edit_triggers lists name {gapDayHighChase} (5% above the gap day's high).
  // 2026-12-21: +126, get_stocks: higher_low is the height of the low, not of the price, and reports_within_days is the next report, never one already out.
  // 2026-12-21: +206, get_stocks: trend_template names its 8 checks, so a playbook's uptrend isn't rebuilt from other columns.
  // 2026-12-22: +150, ER-261: the outlook takes five steps, each named in its field.
  // 2026-12-22: −7, ER-263: get_stocks says a row has the opinion whole.
  // 2026-12-22: +57, get_stocks: every screened row says how long since the high and the stock's base.
  // 2026-12-22: +253, ER-257: get_news takes our stocks in a situation, and `since` as days back (7d).
  // 2026-12-24: +60, ER-266: get_stocks lists our stocks by outlook too (sort_by).
  // 2026-12-28: +6, edit_triggers' volume line says a down day's volume is selling.
  // 2026-12-28: +45, get_stocks says a named stock we passed on or dropped comes with why.
  // 2026-12-30: −49, get_news reads Alpaca's news, filed by stock: no word on titles that name the company, or on stocks unread one by one.
  // 2026-12-30: −6, a read at row says reasons come only on triggers that fired.
  // 2026-12-31: −23, get_stocks: a screened row's base is one of the market columns, so it isn't named again.
  // 2027-01-01: −78, get_stocks: the line about the latest quarter lagging the last report goes; the Quarter cell says it on the row.
  "research-run": 36_053,
  // 2026-11-18: −497, get_market_context leaves the trigger run: the market numbers block carries the same numbers.
  // 2026-11-18: −987 on the trigger run, its stock (the ticker, the thesis id, the trigger id) leaves place_trade, close_position, manage_position and update_thesis: tactical-run.ts hands it to the tools.
  // 2026-11-18: −450, the same: write_note, edit_triggers, sell and add.
  // 2026-11-19: +585, the same edit_triggers.
  // 2026-11-19: +78, the same place_trade.
  // 2026-11-19: −2,231, the same send, its stock code's.
  // 2026-11-19: +1,230, the same `is` words.
  // 2026-11-19: +72, the same get_stocks.
  // 2026-11-19: +168, the same measure.
  // 2026-11-19: +508, stop_watching (its reason; code fills the stock).
  // 2026-11-24: +86, the same.
  // 2026-11-24: +72, the same.
  // 2026-11-30: +18, write_note's opinion says what the save takes, and wait_for_thesis_refresh returns the outlook, conviction, opinion and KPIs.
  // 2026-12-01: −293, the same.
  // 2026-12-01: +343, the same withdraw_trade.
  // 2026-12-02: +945, the same.
  // 2026-12-02: +269, the same.
  // 2026-12-02: +421, review 2.1: get_stocks says a trigger with a price gets its price today and its distance, when a watch began, and the plain company and inherited-rules sentence.
  // 2026-12-03: −212, the same.
  // 2026-12-03: +547, the same.
  // 2026-12-03: +29 each, expert review 2.4: get_stock_data says its market cap and P/E are the live price's, and it gives no chart verdict.
  // 2026-12-03: +244, expert review 1.8: edit_triggers' date measure takes a window's near end (settings.until), with its description.
  // 2026-12-03: −122, expert review 1.8: get_catalyst_calendar leaves the sizing and the exit to the pre-catalyst playbook instead of repeating them.
  // 2026-12-03: +45, expert review 1.6: the drift's new keys.
  // 2026-12-03: +6, expert review 1.3: the same.
  // 2026-12-03: −66, expert review 1.9c–f: four playbooks deleted, so the playbook ids the tools take are eight.
  // 2026-12-03: +17, expert review 1.9a: the same.
  // 2026-12-03: +76, the same get_stocks limit text.
  // 2026-12-03: +128, expert review 1.11-4 and 1.12-5: the % move can be read at the high since we bought (`at`), and a price can be our entry.
  // 2026-12-03: +69, expert review 1.12-1: place_trade's sell_if_below says leave it out for the playbook's line or the widest stop.
  // 2026-12-03: +567, g-edit-condition: edit_triggers' edit takes a new condition (the add's Condition, by reference).
  // 2026-12-03: +405 each, expert review g-pullback-rising: the trend measure (an average rising or falling) joins the conditions.
  // 2026-12-03: −18 each, expert review 1.9b: the insider-buying playbook leaves the playbook list.
  // 2026-12-04: +443, g-sizing-ways: the same place_trade size field and add words.
  // 2026-12-04: +266, expert review 4.3 (the same).
  // 2026-12-04: −505, expert review 1.2: the same.
  // 2026-12-04: −45, the same.
  // 2026-12-04: +482, expert review 4.4: the same.
  // 2026-12-04: −123, expert review 4.5: complete_run leaves the trigger run; the wait tool's words.
  // 2026-12-04: +1,363, g-who-moves: the same.
  // 2026-12-04: +64, review of #1246: the same.
  // 2026-12-04: +247 each, g-look-on-a-day: the date-count measure's On (a named day, settings.date) in edit_triggers.
  // 2026-12-04, review of g-look-on-a-day: +55, the On choice says to name the day after an investor day or a conference.
  // 2026-12-04: −160, g-horizons: the same.
  // 2026-12-05: +163, review of #1259: the house rules add a stock the owner moves (+38); edit_triggers' playbook says what a holding's means, and when NONE (+125).
  // 2026-12-05: −1,631, expert review 5.3-9: get_stocks and get_sec_filings say what they do in a few lines; edit_triggers names the owner's stop setting as Settings does.
  // 2026-12-05: +179, expert review 5.3-8: get_stocks reads an Activity line whole by its id (note_ids).
  // 2026-12-05: +174, a trigger the owner set stays his (#1277): edit_triggers says an agent may only tighten his stop.
  // 2026-12-05: +189, expert review 1.15 (g-group-turn-measure): edit_triggers can watch a higher low ("higher_low").
  // 2026-12-05: +567, expert review 1.15 (g-group-turn-measure): edit_triggers can watch the group's fund against its average ("fund").
  // 2026-12-05: expert review 1.15: the playbook list in the tools' fields names SECTOR_SELLOFF_LEADER.
  // 2026-12-06: −70, expert review F1-1: edit_triggers' news-note measure takes no value (its branch said `value` of an empty list, which no agent could write).
  // 2026-12-06: expert review F1, −746 (the tools' words): edit_triggers says what each measure with no directions watches and its unit (F1-2), its refusals in two sentences, and what an action and On fire mean once, on the trigger added; write_note's verdict and conviction point at How a review ends for what it already says; web_search, wait_for_thesis_refresh and set_catalyst_date lose a vendor's name, database words and a 400-character date pattern.
  // 2026-12-06: +78, the same, expert review F1 (each fact once): edit_triggers says when the higher low and the review clock hold; its example names a playbook as the tools take it.
  // 2026-12-06: +106, the same, second review of expert review F1-29: edit_triggers says a holding's playbook switch replies with the new playbook (its rules and its lines for a holding).
  // 2026-12-06: −523, expert review F1's second read: edit_triggers no longer says the owner's stop setting (a line among the analyst's rules, F1-21); place_trade's floor field loses its rule on where a stop sits (buying.md says it); write_note's conviction no longer defines HIGH, MEDIUM and LOW (conviction.md does, F1-17).
  // 2026-12-06: +16, second review of the same: edit_triggers says when an agent may raise the owner's stop by the setting's own meaning (while the owner's setting keeps floors from going down).
  // 2026-12-06: −4,499, expert review F2-1 and F2-2: edit_triggers' condition is one form with one line per measure, where it had a branch for each of 14; adding and changing share their names (condition, action, fire_mode, reason) and an edit one `value`; each action and fire mode is said once, as a definition.
  // 2026-12-07: +93, expert review F2-6's second read: update_thesis and edit_triggers say a holding may also keep its playbook's failure line, a sale on the close, beside its floor.
  // 2026-12-07: +279, expert review F3 (g-trail-refused): edit_triggers' % move says which line takes which direction, and its `variable` and `settings.at` fields say what they hold (a trail is variable "peak").
  // 2026-12-07: −9, the same write_note.
  // 2026-12-08: −4, expert review 5.10-6: stop_watching says the stock shows as Stopped watching with the reason as its closing note.
  // 2026-12-09: +191, expert review 1.16-4: the playbook ids the tools take gain the four watching playbooks, and a % move can be down from the 20-day high.
  // 2026-12-09: +315, expert review 1.16-5: edit_triggers' setup_id says what naming another playbook does on a watch (the move), and the trigger run's edit_triggers takes it.
  // 2026-12-09: +961, expert review 1.16-6: the trigger run has read_knowledge_library, a playbook in full on demand, the same one text, read before a buy on it or a move onto it.
  // 2026-12-09: +9, Dave's call (the ways field goes): edit_triggers' setup_id says a move puts on what prices and leaves the rest off, naming which and why, as the Writer's save does.
  // 2026-12-09: -110, Dave's call (no kinds of playbook): edit_triggers' setup_id says the move with no kinds (-112); the catalyst calendar's default is its own 100 days (+2).
  // 2026-12-09: -7, the review after #1389: edit_triggers' repeat measure says what it counts, not "a review", since it takes any action.
  // 2026-12-09: +4, the playbooks review (words): thesis_fields' conviction says "How a review ends" and "the last review".
  // 2026-12-09: −126, Dave's yes (the four watching playbooks deleted): the playbook ids the tools take lose the four.
  // 2026-12-09: +130, the same.
  // 2026-12-09: −47, Dec 9's two expert reviews (the owner's yes): the trigger add field says triggers stack, one floor, one sale on the close and one upside sale, and an exact twin changes the one there.
  // 2026-12-09: +65, the same.
  // 2026-12-09: +212, hub row 1.16-8 (change of owner): dispatch_thesis_research takes the analyst on every run, by its name as the other analysts in the book list it, to hand a stock to the analyst whose trade it is (it was the unpinned chat's and the Portfolio Manager's only).
  // 2026-12-10: −17, the same.
  // 2026-12-10: +291, the same.
  // 2026-12-10: −1,353, the tools plan PR 5: read_knowledge_library leaves the list; edit_triggers' schema as the morning run's. The catalyst calendar stays (the Oct 5 NVDA evidence in modes.ts).
  // 2026-12-10: −61, the same.
  // 2026-12-10: +35, the same.
  // 2026-12-10: −643, ER-132 (Dave's call): web_search is the model's own search, no longer our Perplexity tool's definition.
  // 2026-12-10: +125, ER-89: the same group_move line.
  // 2026-12-11: −23, ER-150 PR 1's review: get_stocks' full depth no longer names the playbook's checks, which PR 1 deleted.
  // 2026-12-10: +4,112, ER-150 PR 1: the same get_stocks.
  // 2026-12-11: +892, ER-150 PR 2: get_stocks reads a part of the list (playbook, situation, sort_by and sort).
  // 2026-12-11: −9, ER-150 PR 4: wait_for_thesis_refresh's run id is the one dispatch_thesis_research's reply gave, not a data field.
  // 2026-12-11: −35, ER-150 PR 5 review: get_stocks' detail and description no longer name the raw log, which full no longer has.
  // 2026-12-11: −18, ER-150 PR 1 review: get_stocks no longer searches today's movers in the session.
  // 2026-12-11: +34, ER-150 item 7: get_stocks says each row comes beside its stock table line and chart line, which it no longer carries.
  // 2026-12-11: −15, positions design PR 7: get_stocks sorts by the day's move or the one since the status began (since), one Since in the table.
  // 2026-12-11: +67, positions design PR 7b: get_stocks says a row comes beside its table line, which carries the position, the move since its status began and the triggers; the row says the floor and what it risks.
  // 2026-12-12: +103, positions design PR 7c: get_stocks says a passed or retired thesis is a line of the one table (its Status how and why it ended, its Since the move since, a sold one's Position its sale), newest ended first.
  // 2026-12-12: +223 each, edit_triggers says that in the owner's chat a change his setting keeps for him asks him to approve it: make the call (a chat that had seen the old refusal told him to use the sheet).
  // 2026-12-12: +4, one vocabulary: a trade that waits for the owner is a proposal, never a card (propose_move).
  // 2026-12-14: +70, one list per read: get_stocks says detail is every stock's depth, a row read is a block a stock, and what each situation in the read asks comes once.
  // 2026-12-14: +131, get_stocks' status takes SOLD, DROPPED and REPLACED alone, and says why a stock ended is in its opinion and notes, not its Status.
  // 2026-12-14: +59, get_stocks says a stock just sold that no run has answered is in the just sold situation at its retired status (its side list is gone).
  // 2026-12-14: −9, get_stocks by name defaults to a row: its description no longer says a read by ticker is in full.
  // 2026-12-17: −1,393, ER-189 PR A: get_theses folds into get_stocks; the calendar tool goes (its dates are get_stocks' events_within_days).
  // 2026-12-17: +1,029, ER-189 #1572 and H: get_playbooks joins the list, and get_stocks says the stock table is read before the first message.
  // 2026-12-18: +18, the same.
  // 2026-12-19: −720, measured as the trigger run is sent its tools, with its stock (runStock, tactical-run.ts): the fields code fills leave sell, add, withdraw_trade, propose_move, stop_watching, write_note and edit_triggers.
  // 2026-12-19: −5,570, ER-238: a run on one stock is sent get_stocks' read by ticker or id at a depth, not the screen's filters and sorts (8,967 → 3,397).
  // 2026-12-19: −43, ER-238 review: the same get_stocks words, without when to read a stock again (trigger-run.md says it).
  // 2026-12-19: +60, ER-237: the same write_note verdict.
  // 2026-12-21: +19, ER-243: the chart keys edit_triggers lists name {gapDayHighChase} (5% above the gap day's high).
  // 2026-12-22: +150, ER-261: the outlook takes five steps, each named in its field.
  // 2026-12-22: −7, ER-263: get_stocks says a row has the opinion whole.
  // 2026-12-28: +6, the same.
  // 2026-12-28: +45, the same.
  // 2026-12-30: −6, the same.
  // 2027-01-01: −78, get_stocks: the line about the latest quarter lagging the last report goes; the Quarter cell says it on the row.
  tactical: 25_987,
  // 2026-11-07: +810, write_note can address one note to several stocks, one analyst or the whole account, pinned until a date (lib/agent/shared-notes.ts).
  // 2026-11-13: +372, the same two field texts on record_thesis and update_thesis.
  // 2026-11-14: +87, the same get_portfolio_context description.
  // 2026-11-16: +69, the same update_thesis description.
  // 2026-11-16: −2,509, the same fields leave update_thesis and record_thesis.
  // 2026-11-16: +822, the same place_trade fields and trigger action text.
  // 2026-11-16: +21, the same field words.
  // 2026-11-17: +6,511, the same triggers_with_buy and playbook fields.
  // 2026-11-17: +8, the same field name.
  // 2026-11-17: −864, the same trigger shape.
  // 2026-11-17: +258, the same.
  // 2026-11-17: −114, the same.
  // 2026-11-17: +14, the same.
  // 2026-11-18: −377, the same get_stocks description and fields.
  // 2026-11-18: −432, the same place_trade fields.
  // 2026-11-18: −5,706, the same place_trade field.
  // 2026-11-18: −4,946, the same tools, pass_on_stock on and read_database off; the belief, direction and horizon leave the chat's thesis edit.
  // 2026-11-19: +585, the same edit_triggers.
  // 2026-11-19: −401, the chat's add is #1050's own trigger (its playbook mark kept, no playbook references: it doesn't tailor playbooks) with a key allowed for a price.
  // 2026-11-19: −184, the chat's edit_triggers is #1050's as it was (no chart keys): back to a672's size.
  // 2026-11-19: +78, T2: place_trade's sell price is optional.
  // 2026-11-19: −2,159, the same send, and run_screen puts a row's numbers in its brief.
  // 2026-11-19: −11,010, record_thesis (and its copy of the trigger shape) off the chat, watch_stock (the stock, the reason, a look-again price or day) on it.
  // 2026-11-19: +1,230, the same `is` words.
  // 2026-11-19: +283, watch_stock's look-again is a price, the next report or the event's date.
  // 2026-11-19: +310, the same get_stocks, and read_knowledge_library lists the situations (topic "situation").
  // 2026-11-19: +147, the same measure (+168), and write_note's pinned_until says a pinned note is read above the Activity lines, not that it lists the stock (−21).
  // 2026-11-24: +127, the same, and record_thesis's KPIs and opinion.
  // 2026-11-30: −216, get_portfolio_context sends no thesis text (include_thesis is gone) and wait_for_thesis_refresh returns the new fields; write_note's opinion says what the save takes.
  // 2026-12-01: +31, list_proposals says how long a proposal has waited, not its 24-hour clock (a proposal has no deadline).
  // 2026-12-02: +535, review 4.2's edit_triggers description and field words (the chat still types the owner's prices).
  // 2026-12-02: +269, the same.
  // 2026-12-02: +421, review 2.1: get_stocks says a trigger with a price gets its price today and its distance, when a watch began, and the plain company and inherited-rules sentence.
  // 2026-12-03: −212, the same.
  // 2026-12-03: +371, the same, and place_trade's entry_rationale in plain words.
  // 2026-12-03: +29 each, expert review 2.4: get_stock_data says its market cap and P/E are the live price's, and it gives no chart verdict.
  // 2026-12-03: +244, expert review 1.8: edit_triggers' date measure takes a window's near end (settings.until), with its description.
  // 2026-12-03: −122, expert review 1.8: get_catalyst_calendar leaves the sizing and the exit to the pre-catalyst playbook instead of repeating them.
  // 2026-12-03: −66, expert review 1.9c–f: four playbooks deleted, so the playbook ids the tools take are eight.
  // 2026-12-03: +76, the same get_stocks limit text.
  // 2026-12-03: +128, expert review 1.11-4 and 1.12-5: the % move can be read at the high since we bought (`at`), and a price can be our entry.
  // 2026-12-03: +69, expert review 1.12-1: place_trade's sell_if_below says leave it out for the playbook's line or the widest stop.
  // 2026-12-03: +533, g-edit-condition: edit_triggers' edit takes a new condition (the add's Condition, by reference).
  // 2026-12-03: +289, the same set_catalyst_date text.
  // 2026-12-03: +405 each, expert review g-pullback-rising: the trend measure (an average rising or falling) joins the conditions.
  // 2026-12-03: −18 each, expert review 1.9b: the insider-buying playbook leaves the playbook list.
  // 2026-12-04: +371, g-sizing-ways: the same place_trade and add words (the chat's size is optional; it may still name dollars).
  // 2026-12-04: +517, expert review 4.3 (the same; the chat also has set_conviction and watch_again).
  // 2026-12-04: −500, expert review 1.2: the same.
  // 2026-12-04: −45, the same.
  // 2026-12-04: −1,098, expert review 4.4: the same, and list_runs, read_run and read_accuracy_reports leave the chat.
  // 2026-12-04: +60, expert review 4.5: the wait tool's words.
  // 2026-12-04: +254, g-who-moves: dispatch_thesis_research's brief and edit_triggers' playbook, the same words.
  // 2026-12-04: +247 each, g-look-on-a-day: the date-count measure's On (a named day, settings.date) in edit_triggers.
  // 2026-12-04, review of g-look-on-a-day: +55, the On choice says to name the day after an investor day or a conference.
  // 2026-12-04: −153, g-horizons: the same.
  // 2026-12-05: +163, review of #1259: the house rules add a stock the owner moves (+38); edit_triggers' playbook says what a holding's means, and when NONE (+125).
  // 2026-12-05: −1,631, expert review 5.3-9: get_stocks and get_sec_filings say what they do in a few lines; edit_triggers names the owner's stop setting as Settings does.
  // 2026-12-05: +179, expert review 5.3-8: get_stocks reads an Activity line whole by its id (note_ids).
  // 2026-12-05: +174, a trigger the owner set stays his (#1277): edit_triggers says an agent may only tighten his stop.
  // 2026-12-05: +164, expert review 1.15 (g-group-turn-measure): edit_triggers can watch a higher low ("higher_low").
  // 2026-12-05: +567, expert review 1.15 (g-group-turn-measure): edit_triggers can watch the group's fund against its average ("fund").
  // 2026-12-05: expert review 1.15: the playbook list in the tools' fields names SECTOR_SELLOFF_LEADER.
  // 2026-12-06: −70, expert review F1-1: edit_triggers' news-note measure takes no value (its branch said `value` of an empty list, which no agent could write).
  // 2026-12-06: −1,060, expert review F1 (the facts that read wrong): list_proposals says a card waits the owner's days then expires; get_market_context no longer says the reading sizes buys; get_stocks names why a stock was retired as it is now; read_knowledge_library drops the deleted signal and podcast topics from chat; six chat tools say what they do in today's words.
  // 2026-12-06: expert review F1, −2,222 (the tools' words): edit_triggers says what each measure with no directions watches and its unit (F1-2), its refusals in two sentences, and what an action and On fire mean once, on the trigger added; write_note's verdict and conviction point at How a review ends for what it already says; web_search, wait_for_thesis_refresh and set_catalyst_date lose a vendor's name, database words and a 400-character date pattern; ask_question says its two forms once; get_market_context leaves chat, whose every message carries the market numbers.
  // 2026-12-06: +78, the same, expert review F1 (each fact once): edit_triggers says when the higher low and the review clock hold; its example names a playbook as the tools take it.
  // 2026-12-06: +108, the same, and a situation is looked up by its name on the row (+2): second review of expert review F1-29: edit_triggers says a holding's playbook switch replies with the new playbook (its rules and its lines for a holding).
  // 2026-12-06: −523, the same: edit_triggers no longer says the owner's stop setting (a line among the analyst's rules, F1-21); place_trade's floor field loses its rule on where a stop sits (buying.md says it); set_conviction's conviction no longer defines HIGH, MEDIUM and LOW (conviction.md does, F1-17).
  // 2026-12-06: +16, second review of the same: edit_triggers says when an agent may raise the owner's stop by the setting's own meaning (while the owner's setting keeps floors from going down).
  // 2026-12-06: −4,154, expert review F2-1 and F2-2: edit_triggers' condition is one form with one line per measure, where it had a branch for each of 14; adding and changing share their names (condition, action, fire_mode, reason) and an edit one `value`; each action and fire mode is said once, as a definition.
  // 2026-12-07: +93, expert review F2-6's second read: update_thesis and edit_triggers say a holding may also keep its playbook's failure line, a sale on the close, beside its floor.
  // 2026-12-07: +279, expert review F3 (g-trail-refused): edit_triggers' % move says which line takes which direction, and its `variable` and `settings.at` fields say what they hold (a trail is variable "peak").
  // 2026-12-08: +9,124, review 5.9-4/5.9-10: the chat's `run_screen` (five fixed setup screens) is replaced by `screen_stocks`, one typed filter per screen-table column.
  // 2026-12-08: −4, expert review 5.10-6: stop_watching says the stock shows as Stopped watching with the reason as its closing note.
  // 2026-12-08: +2,655, review 5.9-1/5.9-2: screen_stocks gains the SEC figures' eight growth, margin and return filters. The tool's shape is redone next (one filter list, not a field per column).
  // 2026-12-08: −10,553, review 5.9-2: screen_stocks takes one filter list ({column, min, max} or {column, is}) with each column named once, grouped, in its description, where each of 44 columns was its own field with its own {min, max} and description (13,561 → 3,008 characters).
  // 2026-12-08: +196, review 5.9-R: screen_stocks says again what it doesn't have (estimate revisions, forward estimates, fund holdings; reports from Nov 8; no growth or margins for a foreign filer or a bank).
  // 2026-12-09: +128 / +191 / +191, expert review 1.16-4: the playbook ids the tools take gain the four watching playbooks, and a % move can be down from the 20-day high (the event watch's dip).
  // 2026-12-09: +315, expert review 1.16-5: edit_triggers' setup_id says what naming another playbook does on a watch (the move).
  // 2026-12-09: +124, expert review 1.16-6: read_knowledge_library says a playbook in full is the one text a run on a stock reads, read before a buy on it or a move onto it.
  // 2026-12-09: +9, Dave's call (the ways field goes): edit_triggers' setup_id says a move puts on what prices and leaves the rest off, naming which and why, as the Writer's save does.
  // 2026-12-09: -110, Dave's call (no kinds of playbook): edit_triggers' setup_id says the move with no kinds (-112); the catalyst calendar's default is its own 100 days (+2).
  // 2026-12-09: -7, the review after #1389: edit_triggers' repeat measure says what it counts, not "a review", since it takes any action.
  // 2026-12-09: −63, Dave's yes (the four watching playbooks deleted): the playbook ids the tools take lose the four.
  // 2026-12-09: +130, the same.
  // 2026-12-09: −47, Dec 9's two expert reviews (the owner's yes): the trigger add field says triggers stack, one floor, one sale on the close and one upside sale, and an exact twin changes the one there.
  // 2026-12-09: −19, the Dec 9 playbook reviews' smaller fixes: watch_stock's look-again is a Review (review_price, review_after_next_report, review_event_date).
  // 2026-12-09: +212, hub row 1.16-8 (change of owner): dispatch_thesis_research names the analyst by its name, and may on a pinned chat too.
  // 2026-12-09: daily +154, hub row 1.16-2: the pullback's words say the prior high is a Review, not a half trim (the morning run reads every playbook in full).
  // 2026-12-09: +107, ER-107: write_note's chat description lists the owner's decision on a stock among the yeses to a note.
  // 2026-12-10: +236, the tools plan PR 1 (T-30): list_proposals says its line (the price then, the answer, the price now, the moves since against the S&P) and takes since, until and detail, its status and intent the Order's own values (moves too), the run's own account; read_trade_results says each trade comes with the S&P over its days.
  // 2026-12-10: +123, the tools plan PR 1b: list_proposals' description says each line has when it was answered, a fill's price and what the answer made or lost.
  // 2026-12-10: −17, the tools plan PR 2 (the one get_stocks).
  // 2026-12-10: +287, the tools plan PR 3: get_stock_data reads up to 10 stocks with their reports, get_earnings_data is gone, get_sec_filings takes symbols only and finds a phrase.
  // 2026-12-10: +464, the tools plan PR 4: screen_stocks filters by GICS industry group and industry (two fields) and says the place filters are the stock's saved GICS place.
  // 2026-12-10: −693, the tools plan PR 5: get_portfolio_context is deleted; edit_triggers' schema as the morning run's.
  // 2026-12-10: +35, the same.
  // 2026-12-10: −643, ER-132 (Dave's call): web_search is the model's own search, no longer our Perplexity tool's definition.
  // 2026-12-10: +125, ER-89: the same group_move line.
  // 2026-12-10: +239, ER-150: list_analysts and read_analyst_config say what their one line and full text hold.
  // 2026-12-11: −23, ER-150 PR 1's review: get_stocks' full depth no longer names the playbook's checks, which PR 1 deleted.
  // 2026-12-10: −1,838, ER-150 PR 1: get_stocks replaces get_stock_data, screen_stocks, get_market_movers and get_earnings_calendar.
  // 2026-12-11: +892, ER-150 PR 2: get_stocks reads a part of the list (playbook, situation, sort_by and sort).
  // 2026-12-11: −627, ER-150 PR 3: get_trades replaces list_proposals and read_trade_results.
  // 2026-12-11: +45, the same: get_trades' playbook takes none.
  // 2026-12-11: −9, ER-150 PR 4: wait_for_thesis_refresh's run id is the one dispatch_thesis_research's reply gave, not a data field.
  // 2026-12-11: −35, ER-150 PR 5 review: get_stocks' detail and description no longer name the raw log, which full no longer has.
  // 2026-12-11: −18, ER-150 PR 1 review: get_stocks no longer searches today's movers in the session.
  // 2026-12-11: +34, ER-150 item 7: get_stocks says each row comes beside its stock table line and chart line, which it no longer carries.
  // 2026-12-11: +1,983, positions design PR 4: get_positions reads the positions, open or sold, a row each or the totals by analyst or playbook; get_trades is orders only, with a position filter.
  // 2026-12-11: −15, positions design PR 7: get_stocks sorts by the day's move or the one since the status began (since), one Since in the table.
  // 2026-12-11: +67, positions design PR 7b: get_stocks says a row comes beside its table line, which carries the position, the move since its status began and the triggers; the row says the floor and what it risks.
  // 2026-12-12: +103, positions design PR 7c: get_stocks says a passed or retired thesis is a line of the one table (its Status how and why it ended, its Since the move since, a sold one's Position its sale), newest ended first.
  // 2026-12-12: +223 each, edit_triggers says that in the owner's chat a change his setting keeps for him asks him to approve it: make the call (a chat that had seen the old refusal told him to use the sheet).
  // 2026-12-12: +912, write-ups T-77: get_writeups reads any agent's write-ups.
  // 2026-12-12: +46, get_writeups with since and no limit reads every one since then, up to 10.
  // 2026-12-12: +3, one vocabulary: a trade that waits for the owner is a proposal, never a card (get_trades, write_note).
  // 2026-12-14: +70, one list per read: get_stocks says detail is every stock's depth, a row read is a block a stock, and what each situation in the read asks comes once.
  // 2026-12-14: +131, get_stocks' status takes SOLD, DROPPED and REPLACED alone, and says why a stock ended is in its opinion and notes, not its Status.
  // 2026-12-14: +59, get_stocks says a stock just sold that no run has answered is in the just sold situation at its retired status (its side list is gone).
  // 2026-12-14: −9, get_stocks by name defaults to a row: its description no longer says a read by ticker is in full.
  // 2026-12-17: −1,393, ER-189 PR A: get_theses folds into get_stocks; the calendar tool goes.
  // 2026-12-17: −366, ER-189 PR E: get_positions reads the account and the sold positions, no open rows or status.
  // 2026-12-17: +957, ER-189 #1571, #1572 and H: get_analysts in place of list_analysts and read_analyst_config, get_playbooks and get_market_context join the list.
  // 2026-12-17: +610, ER-208: ask_question says the advice comes first, in the message before it, the recommended answer is the first option, marked "(Recommended)" with why, each other option says what it costs or gains, and no option changes a setting to fit one trade.
  // 2026-12-17: +373, get_trades takes group: the totals by analyst, playbook or stage instead of a line each.
  // 2026-12-17: +71, get_analysts says each analyst's line names the stocks it may cover.
  // 2026-12-18: +17, get_writeups names the desk review among the agents that keep one.
  // 2026-12-18: +18, the same.
  // 2026-12-19: +37, ER-238 review: get_stocks' row says a block's cells and the floor as #1619 (ER-236) leaves them (the floor on its own trigger's line).
  // 2026-12-21: +126, get_stocks: higher_low is the height of the low, not of the price, and reports_within_days is the next report, never one already out.
  // 2026-12-21: +206, get_stocks: trend_template names its 8 checks, so a playbook's uptrend isn't rebuilt from other columns.
  // 2026-12-22: +150, ER-261: the outlook takes five steps, each named in its field.
  // 2026-12-22: −7, ER-263: get_stocks says a row has the opinion whole.
  // 2026-12-22: +57, get_stocks: every screened row says how long since the high and the stock's base.
  // 2026-12-24: +60, ER-266: get_stocks lists our stocks by outlook too (sort_by).
  // 2026-12-28: +6, the same.
  // 2026-12-28: +45, the same.
  // 2026-12-30: −6, the same.
  // 2026-12-31: −23, the same.
  // 2027-01-01: −78, the same.
  principal: 46_120,
};
const RUN_MODE: Record<string, string> = { "research-run": "MORNING_PLAN", tactical: "INTRADAY_TACTICAL", principal: "PRINCIPAL_CHAT" };
/** The trigger run is sent its tools with its stock set (tactical-run.ts), so it is measured that way. */
const RUN_CTX: Record<string, object> = { tactical: { runStock: { ticker: "X", thesisId: "t", triggerId: "g" } } };

function toolDefinitionChars(mode: string): number {
  const all = createResearchTools({ runId: "size", userId: "u", accountId: "a", analystId: "an", runMode: RUN_MODE[mode], runEnvironment: "PAPER", ...RUN_CTX[mode] } as never) as Record<string, { description?: string; inputSchema: unknown }>;
  const allow = (MODES[mode as keyof typeof MODES] as { toolAllowlist?: readonly string[] }).toolAllowlist ?? Object.keys(all);
  return allow.filter((n) => all[n]).reduce((sum, n) => sum + (all[n].description ?? "").length + JSON.stringify(zodSchema(all[n].inputSchema as never).jsonSchema).length, 0);
}

describe("the five agent prompts, by size", () => {
  beforeAll(() => jest.useFakeTimers({ now: new Date("2026-10-01T12:00:00Z") }));
  afterAll(() => jest.useRealTimers());

  for (const name of Object.keys(RECORDED) as Array<keyof typeof RECORDED>) {
    it(`${name}: ${RECORDED[name].toLocaleString("en-US")} characters`, () => {
      expect(SAMPLE_PROMPTS[name]().length).toBe(RECORDED[name]);
    });
  }
});

describe("the four agents' tool definitions, by size", () => {
  for (const mode of Object.keys(RECORDED_TOOLS)) {
    it(`${mode}: ${RECORDED_TOOLS[mode].toLocaleString("en-US")} characters`, () => {
      expect(toolDefinitionChars(mode)).toBe(RECORDED_TOOLS[mode]);
    });
  }
});
