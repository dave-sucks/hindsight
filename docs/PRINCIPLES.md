# How we build agents

> The standard for every agent in Hindsight, from the architecture down to the words in a sentence. Read it before you change an agent, a playbook, a rule, a context item, a skill or a tool.
>
> Hindsight is an agent trader. It trades well because of its training (instructions, playbooks, skills) and its context (the facts in front of it), not because of rules in code. When an agent gets something wrong, §6 is the order to work in.
>
> It is a living document. When we learn something that should hold for every future change, it goes here, in the same PR. It holds rules, not history: the history is in git and the PRs.

---

## 1. Two perspectives, always both

Every change is judged twice.

**The expert trader** has run money for twenty years in the style the change touches: breakouts, pullbacks, earnings drift, compounders, biotech events. They ask three things:
- What exactly would I look at here?
- What number would make me act?
- What would I do?

Every field, rule and sentence has to survive those questions in the details: the exact column, the exact percentage, the exact verb. "Review if below the 200-day average" and "Stop watching if below the 200-day average on the close" are different decisions. The trader knows which one their style means, and why.

**The agent architect** builds agents for a living and keeps up with how the best ones are built. They ask three things too:
- Is this in its one right home?
- Will a model read it the way we mean it?
- Can we show the change made the agent better?

When the two disagree, the trader decides what the firm does. The architect decides where it lives and how it is written.

---

## 2. How a trading firm works, and where each part lives here

A disciplined trader approaches every stock through the same few layers, and each layer has one home here.

| What the trader has | What it means on a real desk | Home in Hindsight | Today |
|---|---|---|---|
| A strategy for each kind of stock | Stocks like this are always approached the same way: buy the breakout from a base on volume; buy the pullback to a rising average; buy after an earnings gap that holds; run up into an event and get out before it. Each strategy comes with its own sell rules. | Playbooks (`lib/agent/knowledge/playbook-templates.ts`, Settings → Playbook). The run that sees a stock files it under one of its analyst's playbooks, and moves it onto another when it has become a different trade; code writes the playbook's triggers from the chart. The analyst's strategy says which playbooks it uses and why, never how to trade them (§4). | Built. Being reviewed (§8): the compounder done, the pullback in review. |
| A plan for one stock | After studying one company: these are my levels, this is what would make me buy, add, trim or leave, and this is when I look again. | The stock's own triggers (`edit_triggers`), each with its reason. | Built |
| Rules for everything, by the numbers | Any stock that moves 7% in a day on heavy volume gets a look. Every stock gets a look the day after it reports. These apply whatever the playbook. | Account rules (Settings → Triggers) and analyst rules (the analyst's Triggers tab), inherited by every stock. | Partly. The earnings rule is set; a big-day rule is not. |
| News that matters whatever the price does | A CEO resigns, a drug is rejected, a deal is announced. The chart can be flat while the decision changes. | The Market Reviewer's notes, each marked by impact. | Partly. "High" is over-used, and it wakes only the next morning run. |
| The book and the market | Before any buy: how many positions, how much in one sector, how much cash, and what the market is doing. This can overrule a buy on one stock. | Position sizing (`lib/agent/position-sizing.ts`) and the Portfolio Manager. | Partly. A 2% move in the S&P on the day, down or up, starts a Portfolio Manager run (the account's market triggers, Settings → Triggers). Concentration has no written rule. |
| A scan for new names | Every night the whole market is screened for stocks that fit a strategy. A rule that finds new stocks is a scan, not a trigger: triggers only watch stocks we already follow. | The discovery agents, over the evening screen table (`get_stocks`). | Built: Earnings winners, Off until the owner turns it on |
| Looking back | Every closed trade is graded: did the plan work, and did we follow it? | The trade evaluator, the weekly accuracy report, Performance. | Partly |

Two rules hold across the layers.
- **Which rule wins.** A stock's own trigger beats every rule it inherits from its analyst or the account. When two triggers on one stock disagree, for example a playbook's "Stop watching below the 200-day" and an account rule that buys below it, that is a bug in the rules. Fix it in the rules; don't leave an agent to settle it run by run.
- **What may trade by itself.** An account or analyst rule can wake an agent, or sell by itself (Auto-sell). Only the owner can make a buy, add or trim Auto, and only on one stock (`lib/agent/triggers/fire-mode.ts`). Every other fire wakes an agent, and the agent decides.

---

## 3. An agent is five things

Every agent is built from five parts, each with exactly one home in the code. This is the shape Anthropic publishes for agents ([context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [writing tools](https://www.anthropic.com/engineering/writing-tools-for-agents)). If what you are building doesn't fit one of the five, the design is wrong.

| Part | Home | What it is |
|---|---|---|
| Instructions | `lib/agent/engine/agents/<agent>.md` | The agent's job, the same on every run. Shared text comes in only by import: `@rules.md` (house rules, how you write) and `@research-rules.md` (the Writer, the Holding refresh). No code writes instruction text. |
| Context | `calls` on `lib/agent/engine/agents/<agent>.ts`; `lib/agent/engine/calls.ts` | Reads made up front as tool calls: the engine runs each through the tool's own code before the model starts, with what the run is about (a stock, an analyst, the account), and sends it as an earlier call and its reply. The agent sees the call that made it, and the run page draws it as a tool row. Data, never rules. |
| Tools | `lib/agent/tools/`, listed on the record | One job each, with only the fields the action needs. Code fills what it knows (`fromRun`, `schemaFor`). A tool refuses only what is impossible or what an owner's setting forbids, and says what to do instead. On a judgment call it states the consequence in its reply, in numbers, and the agent decides. |
| Message | Whoever starts the run | You, another agent's brief, a trigger fire, a fill, or the schedule. |
| When it runs | `SCHEDULE` in `lib/agent/engine/schedule.ts`, or an event | Plus one automatic date line on every run. |

The run page's Context panel and the Agents page (`/how-it-works/agents`) show all five for every agent, read from the same records.

### How to add things

| You want | Do this | Not this |
|---|---|---|
| An agent to know more, or less | Start from its context picture on its guide page (`docs/guide/agents/`), which its record draws: its instructions, what it reads up front (the calls its record lists), its first message, and its tools. Name the decision that needs the fact, or the one that no longer does. Then list the tool call on its record, or take it off | Paste the fact into its `.md`, build it in a run-only code path, or send a fact no decision of the agent's needs |
| An agent to do something new | A tool with one job and few fields; code fills the rest | A new mode or field on an existing tool |
| An agent to decide better | Training: the instructions, the playbook or the skill, with the reason an expert trader would give; or the fact it was missing. Scored across cases (§7) | A refusal, a code condition or a "never do X" sentence aimed at one incident |
| Something that must never happen | A setting the owner owns, the same for every action and every trigger | An "only when" in code |
| Different handling in one situation | Its skill file (`lib/agent/engine/skills/`), attached from the stock's facts; what an analyst may do stays in the agent's own instructions | An if-else that changes the prompt, or code that writes words into a skill |
| A new agent | A record, an `.md`, its up-front calls and tools, and a `SCHEDULE` line or an event | Its own cron, route or prompt builder |
| A trigger on a stock | `edit_triggers`: a playbook trigger by reference, or the agent's own with a reason and a chart key for any price | Code that stamps triggers, or trigger fields on other tools |

### Never
- Choose instruction text in code by a stock's state, the day or a setting. Situations are the one case: a short skill file attached from the stock's facts, the part for a stock we hold or for one we watch. Add nothing to them without the owner.
- Patch one failure at the spot it happened, with a sentence, a refusal or a condition. Find what the agent was missing (§6), fix that, then measure.
- Take a decision away from an agent in code, or overrule one it made.
- Make one action, trigger, moment or stock state behave differently from its general rule (an "only when"). If the outcome is wanted, it comes from a setting the owner already has, applied to everything.
- Put fields, variables or calculations in an agent's text. A number an agent needs is a fact, or a key code fills.
- Build agent-specific plumbing: a special loader path, a prompt builder, a flag only one run reads. Everything goes through the one engine (`buildAgentRequest`, `runAgent`).
- Copy a shared rule into one agent. Change the shared file, or that agent's own `.md`.
- Merge a change to what an agent is sent before the yardstick scores it (§7).

---

## 4. Which home a sentence belongs in, and whose voice it is

Each kind of text is written by a different person on the desk. Write it in that voice, and only that.

| Text | Who is speaking | What it holds | What it never holds | Size |
|---|---|---|---|---|
| Instructions (`<agent>.md`) | The head of the desk giving a new hire their job | Who they are, what they're for, what a good result looks like, how to weigh what needs judgment, and why | Steps, numbers, field names, situations, tool mechanics, anything code checks | As short as the job allows |
| An up-front read (a fact) | The trading screen | Data: the columns a trader would pin, named and formatted for scanning. One stock per line, the same units everywhere, sorted the way a trader sorts. | Advice, rules, "you should" | Only the fields a decision uses. Bulky or optional data is a tool. |
| The analyst's strategy (`analystPrompt`, in the analyst's `get_analysts` read, the first up-front call on every run for that analyst) | The portfolio manager describing their seat to the desk | Its edge; what counts, and the evidence it trusts; what it skips; which of its playbooks it reaches for, and when; when it buys full and when half of its trade size; what it never does | How to buy, add, trim or sell, or when to look again (its playbooks own that); any number a setting, playbook or rule owns; the house rules | About 1,500 characters. Over 2,000 means it carries something that has another home |
| A playbook (`setups.ts`, `playbook-templates.ts`, Settings → Playbook) | The desk's card for one setup, shared by every analyst who trades it | A one-sentence summary; who belongs, in 3–5 checkable facts; what confirms a buy; what failure looks like; its triggers, each with one sentence of reason; its numbers (the widest and closest floor), in code; when it buys half, in its rules | One analyst's taste; one stock's facts; a line no trigger, fact or named moment uses | About 1,500 characters as a run reads it |
| A skill (a situation) | The desk's card for one moment | When this happens: what to find out, in order, what can follow, and what done looks like | General rules and what an analyst may do (those are instructions), data (that is context), tool names, and anything for code to fill in | Under about 1,500 characters, attached only when the moment applies, to the run that answers it |
| A tool's description and fields | The label on an order ticket | When to use it, what each field means in the app's words, what it refuses and what to do instead | Strategy, persuasion, cases | One or two sentences per field |
| A refusal message | The risk manager | The rule in one sentence, and the next legal move | Blame, or a bare "no" | One or two sentences |
| A trigger's reason | The trader writing on their own plan | What this level protects or waits for, in plain words | The level restated, or the rule's name | One sentence |
| A note, a trade's reason, a summary line | The analyst talking to the owner | Everything in `rules.md`, "How you write" | Shorthand, bookkeeping | One paragraph |


### The analyst and its playbooks

A desk has portfolio managers and a book of setups. The manager decides what to own and why; the setup card says how to trade it. Here the analyst's strategy is the manager and the playbook is the card. Claude Code works the same way: `CLAUDE.md` is always loaded, and a skill is loaded when its task comes up.

- **One home for each kind of sentence.** How to trade a setup is the playbook's: the buy, the add, the trim, the floor, the sale, when to look again. Who the analyst is and what it wants is the analyst's. A number is a setting's, a playbook's or a rule's.
- **An analyst narrows a playbook. It never restates or contradicts one.**
  - "Only a beat of 5% or more, with guidance raised" narrows the drift playbook's who-belongs. It goes in the analyst's "What counts".
  - "I add on weakness", on an analyst whose playbook adds only on strength, is a contradiction: the agent gets two rules for one stock.
  - An analyst that trades a setup differently needs a different playbook, or an analyst rule on its Triggers tab, the same for every stock it holds. Never prose.
- **The engine puts them together when it sends them. Nobody merges them by hand.** Every run for an analyst opens with its strategy, then the agent's job, then the playbooks, each in its one text:
  - a run on one stock (the Writer, the Holding refresh, the trigger run, After the buy) gets the stock's own playbook, its lines for where the stock is each marked on the stock or not;
  - every run that may file a stock or move it onto another playbook (the Writer, the Holding refresh, the trigger run, After the buy, the morning run) gets all of the analyst's playbooks in full, since choosing between them takes what each one's buy and exits need. The run that sees the stock is the one that moves it.

  A playbook is shared (the pullback is on all five analysts), so one fix reaches every analyst. That is why they are not one long text per analyst.
- **Every line in a playbook is used.** Each is a trigger, a fact a check reads, or a judgment an agent makes at a named moment (which playbook a stock is on, a fire). A line nothing uses, such as "a risk-on market" with no trigger or fact behind it, becomes one of those or goes.
- **The builder writes the strategy in seven parts** (`lib/agent/modes.ts`): the edge, what counts, what it skips, when it buys, when it's done, how it sizes in words, and what it never does. "When it buys" names the playbooks it reaches for and why. "When it's done" is the belief breaking, never a price.

**A good playbook,** what every playbook unit checks it against. A playbook is its words (what it is for) and its triggers (what it is looking for). It usually has:
- who belongs: a few facts a check can run, not adjectives;
- while we watch: the buys or the Reviews its setup waits for, a stop-watching line where the setup can fail before the buy, and a review clock;
- the floor decided with the buy, so every exit is known at the buy;
- on the holding: the sales, trims, adds and time checks the trade needs, as many as the trader would use;
- every trigger with one job and one sentence of reason, none doing another's job;
- every number in code, none in the words.

---

## 5. How to write a sentence for an agent

1. **Use the app's words, and the same word for the same thing everywhere:** playbook (not setup), trigger, buy price, floor, the owner. "Target" means Wall Street's number only.
2. **Name things exactly as the agent sees them.** If the row says "Next report", the instruction says "next report", not "earnings date".
3. **Give every number its unit and what it is measured from:** "7% from yesterday's close", "2× the 50-day average volume", "21 days before the event date". Never a bare number.
4. **One idea per sentence.** A sentence that joins two rules with "and" is two sentences.
5. **Say what to do, not what to avoid.** "Write the condition you mean" teaches; "don't write backwards triggers" doesn't.
6. **Give the reason for anything that needs judgment.** A reason lets the model handle the case the sentence didn't name. A bare rule gets applied too widely or too narrowly.
7. **No shouting:** no capitals, "IMPORTANT", "NEVER", "ALWAYS" or "you MUST". Current models follow plain text, and they over-apply emphasis.
8. **Examples become templates.** Use one only when you want its shape copied, and use an invented company so its numbers can't leak into real work.
9. **No conditions the model has to check against data.** "If the stock is held, …" belongs to code: the skill attached for a holding, or a field shown only on a holding.
10. **Delete before adding.** A new sentence must say what an expert trader would do and why, and name the runs that showed the gap. If a fact the agent lacked would close the gap, add the fact instead.
11. **Read the whole request the agent gets, not the diff.** A sentence that reads well alone can contradict one 3,000 characters earlier.
12. **The cold read.** Every sentence must make sense to a smart trader who has never seen this app: no code names, constants, field names or file names, no shorthand, no sentence that needs another one to decode it. If the owner couldn't follow it on first read, the agent can't be trusted to either. The same test applies to everything written for the owner: each change on the Expert Review tracker reads "Today the app (or this agent) does X. We change it to Y. Because Z," naming an agent by what it does.

---

## 6. When an agent gets something wrong

Work in this order, before writing anything.

1. **What would an expert trader in that style have done, and why?** Name who works this way (§8, Reading).
2. **Did the agent have what that trader has?** The facts (context), and the way of thinking (the instructions, the playbook, the skill).
3. **Fix the one that was missing, and score it across cases** (§7), not only the one that failed. Scoring is the normal cost of this work, never a reason to move the fix into code.
4. **A reasonable call the owner disagrees with is not a bug.** It is in the stock's Activity, for the owner and the look-back.
5. **Something that must never happen is a setting the owner owns**, applied to every action and every trigger the same way.

| What happened | Where the fix goes |
|---|---|
| The agent didn't know something | A fact, or a better field in one |
| The agent knew, and judged it differently from an expert | The instructions, the playbook or the skill, as the expert's reason rather than a procedure |
| The agent tried something impossible (no shares, no cash, an id that doesn't exist) | A refusal in the tool, with the next legal move |
| The agent tried something an owner's setting forbids | A refusal that names the setting, with the next legal move |

What a refusal is not for: a judgment call. Where a floor goes, how far a buy is from the price, whether now is the time: the tool's reply states the consequence in numbers, and the agent decides.

Two ways this went wrong before. First, incident sentences piled up in the prompts. Then incident rules piled up in code: the "only when" rules listed on the Hindsight Roadmap, milestone R. Both patch one case and leave the next one unhandled. The fix for both is training and context, measured across cases.

**A refusal is an input, given once.** The refused call goes back as the tool's result, with what to do instead, and nothing carries it to a later run. Carried forward, refusals were redone twice in 30 days and sent runs to write on stocks already closed (2026-11-24). Every refusal is recorded (`lib/agent/gate-rejections.ts`), and the homepage Activity shows refused trades and recent open refusals.

**Every field a model can pass has a contract** (`lib/agent/tools/field-contract.ts`). Each field is one of these:
- computed by the app, so it's absent from the schema a run sees;
- chosen from a closed list (an enum);
- judged under a rule a tool enforces;
- an identity that must exist;
- free text.

A new field fails the test suite until it has a row.

---

## 7. How a change is checked

- **The cases.** Real runs replayed from their recordings (`scripts/hero-case.ts`), each cut faithful to its moment, with nothing dated after the run. A trigger or morning case reads the facts its run was sent; to score a change to how a fact is written, pass `--rebuilt-facts` (`scripts/hero-cases/README.md`). A Portfolio Manager or Market Reviewer case is its whole run, cut at its start; it holds the live account, so it stays local and is never committed.
- **When to score.** Once per set of agent work (the changes that will merge together), never per PR or per fix. First build every case's request with `--inputs-only`, which is free.
- **What to score.** Only the cases whose request changed, 2 runs each, reusing the baseline's saved results. A case that drops gets 4 runs, and only if the runner can show the outcome.
- **The cost.** Say the run count and a rough cost before scoring. More than about 40 GPT runs needs the owner's OK. Scoring is how training is tested; a fix is never moved into code to avoid it.
- **The machine.** One heavy job at a time on the build machine.
- **Merging.** Nothing merges without the owner's click.

---

## 8. Reviewing a part, in the details

The rules, screens, skills, tools and instructions are reviewed one part at a time, by sessions that take both perspectives (§1). One lead session runs the review (`/expert-review`). For each unit it starts a fresh session (`/expert-review-unit <unit>`), checks that session's work against this standard, keeps the Expert Review tracker current, and brings each review to the owner. The owner starts the lead once, then answers on the tracker and merges.

**Every review starts from a decision.** Before reading a part's words, find one real decision it shaped: which analyst, which stock, at what price, and what an expert would have done. Trace it to the first step that broke, and keep a second case beside it where the answer should stay the same (`docs/prompts/EXPERT_REVIEW_ROUTINE.md` has the steps). The decision shows where to look; how traders in that style work is still what the case rests on. A change that makes no decision better is upkeep, and says so.

**Where the review lives.** Instructions in the repo, state in one tracker, evidence linked from it, the way agent work is run:
- **How a reviewer works** is this section and the two commands (`.claude/commands/expert-review.md`, `expert-review-unit.md`), versioned with the code.
- **The review's state** is the Expert Review tracker, an Artifact with its own database (https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm), in the task-tracker format: one table of issues under milestones, one status list (todo, working, pr, done, cancelled). Each review, each change it proposes, each gap and each investigation is one issue. A change that needs the owner's yes is assigned to him. He answers by status: Agent working is yes, Cancelled is no, anything else he writes in the issue's notes. Sessions read and write it with the artifact server's database tools, so several reviews can run at once without editing one file. The old hub's collections stay in the same database as the archive, read only.
- **Notes are short:** a few plain lines on an issue, with links out. **Evidence** (a replay's picks, an investigation's full report) is linked from its issue, never left on its own and never pasted in.
- **The reasoning behind a change** goes where the part is documented, its page in `docs/guide/`, so the next session and `/docs` read it beside the part.

Every review is written in the same shapes, set out in `expert-review-unit.md`: the review's issue (verdict, what's wrong, scoring, what later reviews need, the lead's take as one line), one issue per change (today, after, why, layer), and one issue per gap. An investigation is one issue: the question, the answer in two or three lines, the key numbers, and its report.

**The order** follows how a trader thinks, so every edit flows one way:
1. **The rulebook, or what we trade on:** the rules for everything, each playbook, and the book and market rules.
2. **The screen, or what we look at:** the watchlist row, the holding row, the market's read, one stock in full, and the rest of what each agent reads up front.
3. **Reactions:** each skill (a situation's).
4. **Actions:** each tool's fields, descriptions and refusals.
5. **Jobs:** the shared files (`rules.md`, `research-rules.md`), then each agent's instructions, the chat first.

A later layer quotes an earlier one; it never re-edits it. A unit that finds an earlier layer wrong writes it as a gap issue on the tracker.

**One shape is read across, not one part at a time.** A thesis, a stock, a position and a trade each have one shape, written by one writer:
- a thesis by its row (`rowForModel`, `lib/agent/row-for-model.ts`);
- a stock by the stock table (`lib/agent/stock-table.ts`);
- a position, open or sold, by its words (`openPositionWords`, `openPositionCells` for the stock table's Shares, Cost, Gain and Position, `soldPositionWords`, `soldPositionRow`, `lib/agent/position-line.ts`), its share of the account always of the account's value (`lib/portfolio/account-value.ts`);
- a trade by its line (`proposalLine`, `lib/agent/proposal-line.ts`).

Each reaches an agent in three places: up front in the reads made before its first message, in every tool's reply, and on the run page the owner reads. Reviewing one tool, or one context item, at a time is how two tool reviews missed that the same trade was written five ways (ER-150). So any unit that touches one of the four reads it in all three places, side by side, and answers:
1. Is it one look everywhere: the same columns, the same words, in the same order?
2. Is each of its facts said once a run? A fact up front is not sent again in a tool's reply, or twice up front.
3. Does the run page draw it in the words the agent read?

A second writer, or a fact said twice, is a change on the tracker like any other. The map of the three shapes is https://claude.ai/artifact/WNS9tRmQKnQ3nBJCvPbMM9. `lib/agent/shapes.guard.test.ts` fails when code writes one of them another way; it is never widened to let a change through. A read tool's reply carries its stocks in one list, `stocks`, at the one depth it was asked for; a second list beside it (`cards`, `theses`, `quiet_theses`, `passed`, `sold_to_review`, `items`, or a new one) is a second shape of the same stocks, and the same test fails.

**Every part gets the same review.** No part is reviewed in bulk, or lightly because it is rare. The usage counts (`docs/plans/EXPERT_REVIEW_USAGE.md`: calls per tool, sends per context item, how often each situation and playbook occurs, fires per rule) are evidence a review reads, never how deep it goes. A part nothing used gets one more question: why not?
- It is written so the agent can't tell when it applies.
- No analyst trades it, though one should, or a new one should.
- It has no edge.
- Or the book was paused.

**Every review ends with a verdict on the part as a whole:**
- **Keep,** with its fixes;
- **Delete,** with a trader's reason, from what traders in that style do and keep;
- **It matters more than its own fix can reach.** What it needs is somewhere else (an agent's instructions, another playbook, an analyst that doesn't exist yet), and that goes in the findings (below).

**For every item in a unit** (a field, a rule, a sentence), answer three questions:
1. What exactly would an expert in this style look at or do here? Name who works this way.
2. Do our words, fields and numbers say exactly that?
3. Is it in its one right home (§3, §4), written the way §5 says?

**What a playbook unit reviews together.** A playbook is never reviewed alone, because three other texts also tell an agent how to trade its stocks. One unit reads the whole set and decides it on one page:
1. The playbook against the bar in §4: who belongs, its triggers, its numbers. Start with who belongs: run its own test on the stocks on it.
2. Every live analyst that uses it: the lines of its strategy about this setup, and its rules on the Triggers tab. A line that repeats the playbook comes out. A contradiction is decided on this page, one way.
3. The account's rules that reach these stocks (the trail, the report looks): does any of them fight the playbook?
4. What each agent is sent about it: the playbook's one text, a row's checks, the holding triggers.

Each playbook also asks what it would have found on the whole market, not only on our book: run its test and its buy over the last three months where the data allows, and name the best stocks it would have caught and what we did with them. `scripts/market-replay.ts` does this with no model calls: every pick, its base rates, and the best ten marked held, watched, passed or never seen.

**What an analyst unit reviews together.** Each analyst is a unit of its own, reviewed the same way:
1. Its strategy text against §4: the seven parts, about 1,500 characters, nothing a playbook, setting or rule owns.
2. The playbooks it uses, and any it doesn't that fit its edge.
3. Its settings (universe, sizing, positions, hold periods) and its Triggers-tab rules.
4. What it found and traded, and what fit its edge on the whole market that it never saw.

Analyst units and playbook units read each other. A contradiction between them is decided in whichever unit comes first and quoted by the other.

**What a unit produces.** First its proposed changes, one issue each on the tracker: a before → after for every item it would change, in the words, the numbers and the shape of the data an agent sees, field by field and sentence by sentence. Each change carries:
- the trader's reason, naming who works this way;
- the framework check.

The case rests on how traders in that style work, never on our book. The book is small and was paused mid-rebuild, so a count from it only says how today's build behaves. A unit quotes one only where that helps, and never as the reason for a change.

Nothing is built until the owner says yes to a change. Then the unit builds the changes he kept as one PR, scored with its layer (§7). The owner may take a unit out of the order below.

**Two outputs: its fixes and its findings.** A unit builds only the changes inside its part. What the review shows beyond its part, it writes down and never builds:
- an architecture change;
- a playbook to create, merge or delete;
- an analyst to create, or one to change (its text, playbooks, universe or sizing);
- a new agent, job or strategy, even one as large as "buy the day's top three movers on 3× volume before 10 and sell them by 3";
- a change to an instruction or a rule outside its part.

Each goes on the tracker as an issue: what it found, the evidence, and what it would take. Nothing is left out for being out of scope or too big. The owner answers each the same way as a change: Agent working, Cancelled, or a note.

**Reading.**
- **Trading:**
  - William O'Neil, *How to Make Money in Stocks* (bases, buy points, cutting a loss at 7–8%).
  - Mark Minervini, *Trade Like a Stock Market Wizard* (the trend template, the volatility contraction).
  - Stan Weinstein, *Secrets for Profiting in Bull and Bear Markets* (stages, the 30-week average).
  - Bernard and Thomas (1989) on the drift after earnings.
  - Kristjan Kullamägi on episodic pivots and breakouts.
  - How event-driven biotech traders handle a decision date.
- **The screen:** the columns traders pin on professional platforms (Robinhood Legend, thinkorswim, TradingView watchlists).
- **Agents:**
  - Anthropic's [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents).
  - [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).
  - [Writing tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents).
  - [Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills).

---

## See also
- `CLAUDE.md`, "Agents: how they're built": the short form of §3.
- `docs/guide/concepts/agents.md`: how an agent is built, for readers of `/docs`.
- `docs/TRIGGERS.md` and `docs/THESIS_ARCHITECTURE.md`: triggers and the thesis lifecycle.
