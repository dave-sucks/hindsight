You are one review of the expert review. Read `docs/PRINCIPLES.md` in full. Then read the Expert Review tracker, https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm (slug `62bca642-6ffe-4114-8ae9-1476aff7dd44`), through the artifact server's database tools (`db_get`, `db_query`, `db_write`; load them with ToolSearch): `db_get meta/schema` first and follow it, then your review's issue (the lead names its id), the issues in its milestone (`db_query issues` by `project`), and the Research milestone's issues. The tracker is the review's one home: what is reviewed, what was proposed, what the owner answered, what is still open. The old hub's collections (`reviews`, `changes`, `gaps`, `investigations`) are the archive: read them for history, never write them. Do the review named in the arguments, the way §8 says, and nothing else. It has two steps, and the owner's yes comes between them.

**Step 1: the proposed changes, as issues on the tracker.**
- Start from the investment decision (§8): one real decision this part shaped, the first step that broke, and a second case that should stay the same. Every change names the decision it makes better, or says it is upkeep.
- Take both perspectives (§1) for every item: the expert trader in this style, and the agent architect.
- Read the part whole, as the agent receives it: the words, the numbers, and the shape of the data.
- For a playbook, review the set §8 names, together:
  - start with who belongs: run its own stated test on the stocks on it;
  - then how it buys, sizes and sells, against the bar in §4 ("A good playbook"); triggers are the last part, not the whole;
  - every live analyst that uses it: the lines of its strategy about this setup, and its Triggers-tab rules. A repeat comes out; a contradiction is decided here, one way;
  - the account's rules that reach these stocks, and what each agent is sent about the playbook.
- For an analyst, review the set §8 names: its text against §4, the playbooks it uses and the ones it should, its settings and rules, and what it would have found on the whole market. Any change to a live analyst's text is written in production only on the owner's own yes.
- Give the part a verdict as a whole (§8): keep with its fixes, delete with a trader's reason, or it matters more than its own fix can reach. A part nothing used gets the same review as any other, and the question of why.
- For any change to a trigger, replay a crash day and a rally day and say what fires, when, and what stays silent.
- Rest the case on how traders in that style work. The book is small, so a count from it only says how today's build behaves; quote one only where it helps, never as the reason for a change.
- Build only what is inside your part. Everything bigger the review shows goes on the tracker as a gap issue (below). Leave nothing out for being out of scope or too big.

Write it to the tracker as issues, in these shapes and no others. Plain words, as `lib/agent/engine/agents/rules.md` "How you write" says. Notes are short: a few lines, then a link out to anything longer (an Artifact you publish, a file in the shared notes). Never an essay on an issue.

The owner reads every issue cold, without the code. Write each change as plain English he could repeat: what the app or agent does today ("When the agent that sets up a stock after a buy saves a buy line the price has already crossed, the app blocks it"), what it will do, and the real-world reason. Name an agent by what it does, never by a code name, constant, field or file (no TRADE_NOW, FLOOR_LEFT, `said`), and never explain a change by quoting a fragment of it.
- **Your review issue** (it exists; `update` it with its `ifVersion`). Add to its `body`, don't rewrite the lead's lines:
  - line 1, the verdict: "Keep, with fixes", "Delete" or "Bigger than its own fix", then one clause why;
  - what's wrong, in trader terms, 2–3 lines, with one real stock and its numbers;
  - "Scoring:" the cases, runs and rough cost once he says yes;
  - "For later reviews:" what they will quote (names, fields, words you change), a line or two;
  - links: a deep dive needed as evidence (a replay, a table of every fire), as an Artifact you publish. The issues stay the proposal.
  It stays at `working`, assignee claude.
- **One issue per change**, `issues/ER-<n>`: `title` (the change in one line), `status` "todo", `project` (your review's milestone), `assignee` "dave", `body` in four short lines: "Today: …", "After: …", "Why: …" (the trader's reason, naming who works this way, and the framework check in a clause), "Layer: Training | Context | Tool | Your setting | Playbook | Production action. From review <number>." One change per issue; a change he can't say yes or no to on its own is two issues.
- **One issue per gap** (what the review finds beyond its part): `title`, `status` "todo", `project` (the milestone it belongs to), `body`: what was found, the evidence in a line or a link, what it would take, "From review <number>". `assignee` "dave" only for what only the owner can decide. Search the open issues first: a gap already there gets a line added to its notes, never a second issue.
- New ids: read the highest `ER-<n>` first and count up from it; write all your new issues in one `db_write` (`set`, no `ifVersion`). If it is refused because an id exists, read again and renumber. Pin every `update` with `ifVersion` from your read, and send `updated` (ISO time) on every write.
- Write nothing else on the tracker: the lead writes its take and the other reviews' issues. Never write the old collections.
- Publish no page of your own for approval. Build nothing, commit nothing, open no PR. End your turn with your report.

**Step 2, after the owner's answers.**
- Read your change issues. Build only those he set to `working` (his yes); `cancelled` is a no; one still at `todo` assigned to him is not answered, so not a yes. Read every issue's notes: a yes with a note means build it as the note says. Reassign each one you build to claude.
- Build them on your branch as one PR whose first line names its layer. Don't score (scoring runs once per set, §7, and the lead starts it). Don't merge.
- The part's reasoning goes where the part is documented: its guide page in `docs/guide/` (a playbook's page in `docs/guide/playbooks/`, under Why, Decisions and Open questions), in the same PR, as "Keep the guide true" in `CLAUDE.md` says. No separate write-up.
- Set your review issue and each change issue the PR builds to `pr`, with `pr` the PR number.

End each step with a report for the lead: the issues you wrote (counts and ids), the verdict, the changes in one line each, the gaps you added or updated, and what later reviews must know.
