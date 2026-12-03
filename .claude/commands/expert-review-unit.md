You are one review of the expert review. Read `docs/PRINCIPLES.md` in full. Then read the Expert Review hub, https://claude.ai/artifact/DCARFDptxkCwyBhwDLhNbm, through the `ArtifactData` tool (load it with ToolSearch): its `reviews` collection (your row and the rows of the reviews around yours, with their `handoff` notes), its `gaps` collection, and its `investigations`. The hub is the review's one home: what is reviewed, what was proposed, what the owner decided, what is still open. Do the review named in the arguments, the way §8 says, and nothing else. It has two steps, and the owner's yes comes between them.

**Step 1: the proposed changes, as rows on the hub.**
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
- Build only what is inside your part. Everything bigger the review shows goes on the hub as a gap (below). Leave nothing out for being out of scope or too big.

Write it to the hub, in these shapes and no others. Plain words, as `lib/agent/engine/agents/rules.md` "How you write" says; each field a sentence or two, never a paragraph.

The owner reads every row cold, without the code. Write each change as plain English he could repeat: `before` is what the app or agent does today ("When the agent that sets up a stock after a buy saves a buy line the price has already crossed, the app blocks it"), `after` is what it will do, `why` is the real-world reason. Name an agent by what it does, never by a code name, constant, field or file (no TRADE_NOW, FLOOR_LEFT, `said`), and never explain a change by quoting a fragment of it.
- **Your review row**, `reviews/<number>` (`update` it; it exists):
  - `verdict`: "Keep, with fixes", "Delete" or "Bigger than its own fix", then one clause why.
  - `summary`: what's wrong, in trader terms, 2–3 lines, with one real stock and its numbers.
  - `scoring`: the cases, runs and rough cost once he says yes.
  - `handoff`: what later reviews will quote (names, fields, words you change).
  - `raised`: the ids of the gaps you added or updated.
  - `url` and `urlLabel`: only if a deep dive is needed as evidence (a replay, a table of every fire); an Artifact you publish and link. The rows stay the proposal.
  - `status`: "your_call" once every change row is in.
- **One row per change**, `changes/<number>-<n>` (`set`; n from 1): `review` (your number), `n`, `layer` ("Training", "Context", "Tool", "Your setting", "Playbook", or "Production action"), `title` (one line), `before`, `after`, `why` (the trader's reason, naming who works this way, and the framework check in a clause), `decision`: null. One change per row; a change he can't say yes or no to on its own is two rows.
- **One row per gap**, `gaps/<id>` (a short kebab id): `kindLabel` ("Architecture", "Playbook", "Analyst", "Agent", "Instructions", "Tool", "Question", or "Your money"), `title`, `found` (one line), `evidence`, `proposal` (what it would take), `foundBy` (your number), `wentTo` (the review it belongs to, if any), `decision`: "open", and `needsYou`: true only for what only the owner can decide. Read the gaps first: a gap already there gets an `update` (add your evidence and number), never a second row.
- Pin every write with `if_version` from your read. Write nothing else on the hub: the lead writes `take`, the other reviews' rows and "Where it stands".
- Publish no page of your own for approval. Build nothing, commit nothing, open no PR. End your turn with your report.

**Step 2, after the owner's decisions.**
- Read your change rows: build only those with `decision: "yes"`, and read every `comment` (a yes with a comment means build it as the comment says). A row still null is not a yes.
- Build them on your branch as one PR whose first line names its layer. Don't score (scoring runs once per set, §7, and the lead starts it). Don't merge.
- The part's reasoning goes where the part is documented: its guide page in `docs/guide/` (a playbook's page in `docs/guide/playbooks/`, under Why, Decisions and Open questions), in the same PR, as "Keep the guide true" in `CLAUDE.md` says. No separate write-up.
- Set your review row's `status` to "pr" and `pr` to the PR number.

End each step with a report for the lead: the hub rows you wrote (counts and ids), the verdict, the changes in one line each, the gaps you added or updated, and what later reviews must know.
