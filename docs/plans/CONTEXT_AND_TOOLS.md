# What an agent holds and what a tool reads: the review and the plan

Review, Dec 15, 2026. Nothing here is built. It answers the owner's question of Dec 15: why a fact an agent holds from the start (its context) and the tool that reads the same fact don't follow one pattern, and what a Claude-level agent framework does instead. Tracker issue: ER-189.

The short answer:
- Most of the pairs are already right. Where a run holds a fact and has no tool for it, it never re-reads it.
- Where a run holds a fact and the tool that reads it, it re-reads it, because nothing tells it the two are the same thing. One pair already says so (the stock's data) and is not re-read; the stock's row and the book don't, and are.
- The fix is Claude Code's own: say once, in the tool's description, that a read in the first message is that tool's reply; give each such read a heading with its depth and its time; and keep the one rule about reading deeper in one shared file. No new field, no new tool, nothing that refuses a read.

## 1. The standard: how Claude Code gives an agent its facts

What was checked (Dec 15): Claude Code's docs and the Agent SDK's docs; Anthropic's posts on context engineering, writing tools and Agent Skills; and this review's own session, which is a Claude Code session, so what it was sent is direct evidence of how Claude Code sends things.

| What | How Claude Code does it | Source |
|---|---|---|
| Instructions that always apply | CLAUDE.md is loaded at launch, into the conversation. It is an ordinary file, so the Read tool can open it too | code.claude.com/docs/en/how-claude-code-works ("Your CLAUDE.md files"); agent-sdk/modifying-system-prompts ("injects their content into the conversation") |
| How a fact given up front is labelled | By what it is and where it came from: "Contents of /…/CLAUDE.md (project instructions…)". The git status is labelled as "a snapshot in time" that "will not update during the conversation" | This session's own first message |
| A file the user names | Its content goes in the conversation, cut at the Read tool's limit (25,000 tokens). No tool call is made: it is attached, in the Read tool's form | code.claude.com/docs/en/common-workflows |
| What the tools say about reads already made | The Read tool's description: don't re-read a file you just edited, "the harness tracks file state for you" | This session's tool list |
| Everything else | Read just in time: "CLAUDE.md files are naively dropped into context up front", while glob and grep "retrieve files just-in-time" | Anthropic, *Effective context engineering* ("Claude Code is an agent that employs this hybrid model") |
| A large library | Skills: the name and description of each are up front; the whole SKILL.md is read with a tool when the task needs it | Anthropic, *Equipping agents… with Agent Skills*; docs: "the full content only loads when a skill is used" |
| How much a read returns | A concise or detailed reply the agent picks (a `response_format` enum, concise about ⅓ of the tokens); tools that don't overlap | Anthropic, *Writing tools for agents* |

What the standard implies for a fact that is both given up front and readable by a tool:
1. **It is one text, in one form.** A file named by the user arrives in the Read tool's form and under its limit. Hindsight already does this (§2).
2. **The agent is told what it holds and when it was taken.** CLAUDE.md comes with its path; the git status says it is a snapshot that won't change. The label is a fact about the data, not advice.
3. **The tool says once what a second read brings,** in its own description, for every agent that holds it. The agent's instructions don't repeat it.
4. **Up front is for what the run always needs and is small; a tool is for what it needs sometimes or is large.** CLAUDE.md is up front; the rest of the repository, and every skill's body, is behind a tool.

Not found, so not relied on: an official statement that Claude Code drops a second read of an unchanged file (a third-party changelog mirror says version 2.1.86 does; the official changelog was not checked), and any wording that frames an attached file as a tool call already made.

## 2. Why Hindsight calls a tool before the run and pastes its reply up front

The owner asked this directly. The answer:

- **Why up front at all.** Every run needs its stock, or its book, at its first step. Fetching it by tool costs a request that re-sends everything before it (about 25–30k tokens a step, mostly cached; ER-144). A fact the run will read anyway is cheaper up front, and it caches. That is Claude Code's hybrid: what is always needed comes up front, the rest by tool.
- **Why it is the tool's reply and not its own text.** Before Dec 11 a stock reached an agent in at least 8 shapes and a waiting trade in 7 (ER-150). Each extra shape is one more thing an agent learns and one more thing to review. So the rule became: everything up front is a call of the same tools, printed as the tool gives it (ONE_SHAPE.md rule 11). ER-150's reason was Claude Code's own: a file reads the same whether it was loaded up front or read by a tool.
- **Does the reason hold against the standard?** The first half does: one writer, one text, one form is exactly how Claude Code attaches a file. Calling the tool's own code to build it is just how Hindsight guarantees that, and is fine.
- **What was missed is the other half of the standard.** Claude Code tells the model what it holds (the path, "a snapshot in time"), and its tools say what a second read brings. Hindsight made the text the same and never told the agent so. In one place it hid the link on purpose: the book's heading named the tool once ("Your book (get_theses)"), a run read that as an order to call it, and the name came out (expert review 5.3-7). Then the gap was patched one agent at a time with sentences (#1523, #1537, #1546), which is the pattern this review exists to stop.

## 3. Each part, against its tool

The counts are from production, read only. Trigger runs: 28 since the tools set went live (Dec 10, 11:30 ET, to Dec 15). The morning runs: ER-185's read of the 8 runs of Fri Dec 11 and Mon Dec 14.

| Part | Its tool | Same, similar, or its own | Agents holding both | What runs do with the pair | Verdict |
|---|---|---|---|---|---|
| The analyst (its brief) | `read_analyst_config` | The same text | None of the analyst agents. The look back holds the analysts as lines and the tool for one in full | Never re-read | **(d)** Keep. On the look back the line up front and the tool's full read are two depths of one read |
| The analysts as lines (the chat at the portfolio level, the managers) | `list_analysts` | The same lines | The chat at the portfolio level | Not counted | **(a)** The part is the tool's reply; its description says so |
| The other analysts | `list_analysts` | The same lines, without the run's own analyst | None | Never re-read | **(d)** Keep |
| The analyst's playbooks, the stock's playbook | `read_knowledge_library` (a playbook by id) | The same text (one writer since #1464) | None. The trading runs lost the tool on Dec 10 | Never re-read | **(d)** Keep up front in full on the runs that choose a playbook. The tool stays on the chat and the look back. See below |
| The stock's situations (instructions part) | `get_theses` at row or full carries "what each situation asks" | The same words | The trigger run (its stock's row), the Writer on a stock it already covers (its stock in full) | Sent twice; nothing to re-read | **(c) in time, held now.** One copy, from the read. Held because a scored test once put the words at the end of the instructions on purpose (below); ER-179 |
| The analyst's room | None (`place_trade` counts it) | Its own | None | n/a | **(d)** Keep |
| The market numbers | `get_market_context` | The same text | None. The tool is only on the analyst builder and editor, which have no part | Never re-read | **(b)** Already done. Keep |
| The portfolio snapshot | `get_positions`, `get_trades` | Different since #1473: the snapshot is the account (balance, cash, its periods), the positions and trades are rows | The chat, the look back | A call is a deeper read, not a repeat | **(d)** Keep both, each said once |
| The stock as its row (the trigger run) | `get_theses` by id at row | The same text | The trigger run | Re-read in full in 15 of 28 runs (14 at full). On Dec 15, 5 of 5, each in the first step, beside a filings read, before a word of reasoning | **(a)** The part is the tool's reply; the tool's description says so; the heading says "as a row" and its time |
| The stock in full (the Writer, the holding refresh, After the buy, the trade write-up) | `get_theses` by id at full | The same text | None of them holds `get_theses` | Never re-read | **(d)** Keep |
| The stock's data | `get_stocks` at full | The same text, plus the business's returns | The trigger run, After the buy | 0 of 5 trigger runs read it again on Dec 15. Its text and the tool both say it is "as of the time it gives: read again for a later price" | **(a)** Already in this shape: the model for the rest. Making it literally the get_stocks call stays held (ONE_SHAPE.md §13) |
| The book (an analyst's two reads; the account's table) | `get_theses` | The same text | The morning run, the chat, the Market Reviewer, the Portfolio Manager, the look back | 42 stocks read in full across 8 morning runs, 31 of them quiet watches; the full read gave the decision nothing in 9 of 11 stocks in a situation; the second reads were a third of input. The Portfolio Manager re-read its table first in 8 of 8 runs before ER-150 | **(a)** As the stock's row |
| The message | None | Its own: the fire, the brief, the kickoff | n/a | n/a | **(d)** Keep, said once |

Tools with no part, which stay as they are: the web search, the filings, the catalyst calendar (bulky or only sometimes needed), and every tool that acts.

**Why the trigger run still re-reads, after three sentences.**
- The stock's heading says nothing about what it is: "## $LLY, the stock and its thesis". Its data's heading says it is live as of a time and what a new read brings, and is not re-read.
- `trigger-run.md` imports `reading-stocks.md`, which still says "Read a stock in full when your decision rests on what its row leaves out". That is the sentence #1546 took out of `trigger-run.md`, still sent to the same run.
- `get_theses`' description says "call this for stocks by ticker or id".
- Dec 15's 5 runs started before #1546 merged, so Wednesday Dec 16's runs are its first test. The two causes above remain whatever they show.

**The playbooks: the owner's question.** "I don't see why playbooks don't work alongside a similar tool shape." They do, already, in Claude Code's terms:
- A playbook is one text, the same up front and from the library tool (`playbookText`, since #1464). The tool's list gives each playbook as a line and its id gives it in full: the same line-and-full shape `get_theses` has.
- Where each goes matches Claude Code's split. The runs that may file a stock or move it onto another playbook get their analyst's playbooks in full up front, the way CLAUDE.md is: always needed, a few thousand characters, cached at the start of every run (PRINCIPLES §4). The chat and the look back, which need one now and then from all eight, read them by tool, the way a skill's body is read.
- Moving the trading runs to a skill's shape (each playbook's summary up front, the whole text by tool) would save little and cost a step whenever a run chooses or acts on one. A run choosing between playbooks needs each one's who-belongs and its buy, which is most of the text.
- A `get_playbooks` read beside `get_theses`, `get_stocks` and `get_trades` (the library's playbook topic under the family's name) would be a rename for two agents that show no problem with today's tool. Not proposed; his to ask for.

**The situations, held.** The clean shape is one copy, the one the read carries. But a scored test of Nov 18 put the stock's situations at the end of the trigger run's instructions on purpose: the NVDA case went 6 of 6 there and 3 of 6 in the message (AGENT_ENGINE.md). Dropping that copy is the change the test spoke to, so it is not done on words alone. ER-179 stays where the owner put it (fine for now, a later task); it needs one small scored check of that case, or his word that a live sale fire is the check.

## 4. The one shape for the pair

For every part that is a read tool's reply (the stock's row and in full, the stock's data, the book's reads, the analysts' lines):

1. **The tool's description** says it once, for every agent that holds the tool: a read in your first message is this tool's reply, at the depth and time its heading gives; a call for the same stocks at the same depth brings the same text. Call it for other stocks, for more depth, or for a later price. (`get_theses`, `get_stocks`, `list_analysts`; `get_theses` loses "call this for stocks by ticker or id".)
2. **The part's heading** says what was read, at what depth, and when, in the tool's own depth words: "LLY as a row, read at 9:30 AM ET"; "Your book, a line each, read at 9:58 AM ET"; "Your stocks in a situation, as rows". It never names the tool (5.3-7 showed a tool's name in a heading reads as an order). The body stays the tool's text, unchanged.
3. **One instruction sentence, in one shared file** (`reading-stocks.md`, which all six agents that read stocks import): what your first message holds is already read, and a stock there as a row is your read of it; read deeper only when a decision rests on what the row leaves out. The copies #1537 put in `morning-run.md` and #1546 put in `trigger-run.md` come out (a shared rule copied into one agent is a Never in PRINCIPLES §3).

No new field, no new kind, no new tool, and no code that refuses or drops a read: a run that reads its stock again still gets it. This is what the stock's data already does, and its 0 of 5 is the evidence it works.

## 5. The plan

Each PR is one job, its layer first, judged on live runs (no paid scoring, the owner's rule since Dec 10). Before each that changes what an agent is sent, the free check builds every case's request (`--inputs-only`) and the diff is read agent by agent. Each updates the guide pages its change touches. All three change what agents are sent, so all three need the owner's yes.

1. **Tool: the read tools say what a read up front is.** One sentence in `get_theses`, `get_stocks` and `list_analysts`; `get_theses` drops "call this for stocks by ticker or id". Free check: the tools block grows by about 600 characters on every agent with these tools, and nothing else changes.
2. **Context: the headings of the reads up front.** The stock's row and the stock in full (`stockReadText`), the book's two reads (`bookReadText`), the stock read the chat is given. Depth and time only. Free check: each heading changes by a few words on every agent with the part, and no body changes.
3. **Training: one rule for reading deeper, in one file.** `reading-stocks.md` takes the sentence in §4; `trigger-run.md` and `morning-run.md` lose their copies. PRINCIPLES §3 gains one line on the pair: a fact up front that a tool also reads is that tool's reply, labelled with its depth and time, and the tool says what a second read brings. The guide's "How an agent is built" says the same. Free check: the trigger and morning requests shrink by the two copies.

The checks after, against these counts:
- Trigger runs that read their own stock again: 15 of 28 since Dec 10, 5 of 5 on Dec 15. Input a run: 107k on Dec 15 against 57k on Dec 8.
- Morning runs: stocks read in full (42 across 8 runs, 31 quiet watches) and input a run (215k on Fri Dec 11, 347k on Mon Dec 14).
- The Portfolio Manager's and the look back's first call: a re-read of their table (8 of 8 before ER-150).
- Read on Wed Dec 16's runs first, for #1546 and #1537 on their own; the PRs land after, so their effect is not mixed with those.

Held, each for the owner:
- ER-179: the situations once (above).
- `get_playbooks` as its own read (above).
- The stock's data as the `get_stocks` call itself (ONE_SHAPE.md §13).

## 6. Looked at and not changed, and what isn't settled

Looked at, left as it is:
- The playbooks up front in full on the trading runs, and the library tool on the chat and the look back (§3).
- The market numbers: already the part alone, with the tool only where the part isn't.
- The portfolio against `get_positions` and `get_trades`: different facts since #1473.
- The message: its own.
- Whether a stock read up front should be cut deeper or shallower (row against full for the trigger run): the owner decided row on Dec 10; this review changes how it is labelled, not what it holds.

Not settled:
- **Why the trigger runs reach for full at their first step.** The 5 runs of Dec 15 did it before any reasoning, so their words don't say what they wanted from it. The likeliest field is a trigger's reason, which a row leaves out and a run editing triggers may want. If the re-reads go on after these PRs, the next question is the one ER-185 asked for the morning run: what did the full read give that the row lacked, counted over a week. That is a question for the one shape (what a row carries), never another sentence.
- **Whether Claude Code drops a second read of a file it already has.** A third-party mirror of its changelog says so; the official changelog wasn't checked. Nothing here relies on it: §4 refuses no read.
- **The trigger runs' calls to `get_stocks`** (5 of 28 since Dec 10) were counted, not opened, so how many were the run's own stock isn't known.
