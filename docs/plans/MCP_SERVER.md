# Hindsight in ChatGPT and Claude (the MCP server)

> PRs 1 to 5 are built. Written Dec 28, 2026. The owner's answers the same day are in §9: sign-in through Supabase with no new vendor, no tool that makes or changes a trade, and theses and analysts writable from outside.
>
> **Layer:** a tool (one new way in to the tools the chat already has) and an owner's setting (what each connected app may do). No agent's instructions, context or decisions change.

## 1. What it is

Today you talk to the desk in one place, the chat at `/chat`. This adds a second place: ChatGPT, Claude, or any app that speaks the Model Context Protocol (MCP). You add Hindsight there once, sign in, and that app's model can read your book, write notes, edit triggers, write or change a thesis and suggest a new analyst or a change to one, with the same tools and the same refusals as the chat. It cannot make, change, approve or decline a trade: those stay in Hindsight. The tables, a waiting proposal and the thesis draw inside that app's conversation.

It is the chat's tool list reached from outside. It is not a second set of tools, and no rule is copied.

| An agent's part | In the chat today | From ChatGPT or Claude |
|---|---|---|
| Instructions | `chat.md` and the house rules | A short text the server hands the app when it connects, from one file. The app's own model reads it; we don't run that model. |
| Context | Five reads made before each message | The same five tools, which the app's model calls itself. The short text says which to read first. |
| Tools | The chat's list (`lib/agent/modes.ts`) | The same tools through one adapter, without the three that trade. Its web search and its questions are the app's own. |
| Message | You, in `/chat` | You, in that app |
| When it runs | When you type | When you type there |
| Permissions | The approval switch, each analyst's settings | The same, plus one new setting per connected app: its book, and whether it may only read |

## 2. Where the standard is today

Checked on Dec 28, 2026 against the spec, each vendor's docs and npm. Sources are in §11.

- **The spec** is revision `2026-07-28`. It dropped sessions: every request stands alone, which suits Vercel. The next revision is due Mar 30, 2027 and will change the shape of a tool's result.
- **The server libraries** are `@modelcontextprotocol/server` 2.6.0 and Vercel's `mcp-handler` 2.6.0 (both Dec 2026). They serve the new revision and the older handshake some Claude connections still use. The older `@modelcontextprotocol/sdk` 1.x stops at the Nov 2025 revision: building on it is the rewrite to avoid.
- **In-chat components** are an official extension, MCP Apps (`@modelcontextprotocol/ext-apps` 2.2.0). A tool names an HTML view; the app draws it in a sandboxed frame; the view can call the server's tools. ChatGPT and Claude both draw it, so one set of views serves both. ChatGPT's older `window.openai` way still works but is no longer needed.
- **Sign-in** is OAuth 2.1. The server publishes where to sign in; the app registers itself, sends you to a consent screen, and holds a token. The older way an app registers itself (DCR) is deprecated, to be removed no earlier than mid-2027; the new way is a client metadata document (CIMD). Both ChatGPT and Claude use the new one when the sign-in server offers it.
- **WebMCP is something else.** It lets a web page offer tools to an agent that is driving your browser (Chrome trial). It does not draw Hindsight's pages inside ChatGPT or Claude. Not in this plan.
- **Your own pages inside the chat** are possible: a view may frame a page from our domain. ChatGPT allows it for the server's own domain. Claude allows it only in some organizations for a custom connector. So the views are built natively, and a framed page is a later extra.
- **Listing it publicly.** Both ChatGPT's and Claude's directories refuse a connector that makes investment trades. A private connector you add by its address is not affected. For "marketed later" this means the listed version would read and propose only, and the approval would stay in Hindsight.

## 3. The design

### One way to run a tool, two ways in

The engine already runs a tool with no model in the loop: an agent's up-front reads are made that way (`makeCalls`, `lib/agent/engine/calls.ts`). The arguments go through the tool's own schema, its code runs, and the reply is turned into the text the model reads by the tool's own `forModel`.

The MCP adapter uses that same path, moved into one function both call. So a tool's description, the fields this caller is shown (`schemaFor`), its refusals, the refusal ledger and its reply are the same words in both places, from one writer, and `defineTool` does not change.

The tools already take everything from `ToolContext` and read no cookie, so nothing inside a tool changes.

### Who is calling

The app sends a token with each request. The server checks it and reads the user, then the account and the role, the way a page does (`lib/auth/account.ts`). A view-only member gets the reads and nothing else. The check sits behind one function, so the sign-in server behind it can be changed without touching anything else (§10).

The address is one fixed URL on our domain, `/mcp`, chosen once: both apps derive the views' sandbox from the exact address, so changing it later resets them.

### The owner's settings: Settings → Connections

Settings → Connections already lists Alpaca. Each app you connect becomes one more row there, made when you sign in from it:

- which app it is and when it last called;
- **its book:** paper or live, chosen on the consent screen, and the only one it changes. A tool reads the run's book from its context, and there is no page to read it from here;
- **what it may do:** read only, or read and act;
- Disconnect, which ends its access at once.

These are hard stops of the kind the owner owns: they apply to every tool the same way. Everything else stays where it is: the approval switch, each analyst's sizes and universe, who may move a floor.

### What it did is a run

A write needs a run to belong to (a note, a trade and a trigger edit all record their run). The server opens one chat run per connected app per New York day, the same kind the chat opens with no analyst pinned, so each write acts for the stock's own analyst under that analyst's rules. Every call and its reply is saved on that run's thread.

So the Agents page's Runs tab shows "ChatGPT · Dec 28", with each tool row, and a stock's Activity opens that run from the change. The tab leaves our own chats out (they are listed in `/chat`); an app's day is listed there because nothing else shows it, and its page takes no messages. The app's own words between calls are not ours to see and are not saved.

### What the outside model is told

One file, `lib/mcp/instructions.md`, sent as the server's instructions when the app connects. Its first 512 characters hold what matters most, as ChatGPT's guide asks (a writing guide, not a cut-off; Claude Code cuts at 4,096, 2,048 on older versions): what Hindsight is, that the analysts and the account are read first (`get_analysts`, `get_positions`), that every trade is a proposal the owner answers himself, and that a price is a trigger, never words in a note. It imports nothing and code writes none of it.

This is the part that carries least. The chat's training (`chat.md`: lead with the call, the whole book with every trade, a waiting sale judged against the plan) reaches an outside model only as far as that app reads our text. So the chat's advice text is also a skill, `lib/mcp/skills/advising-the-owner/SKILL.md`, made of the chat's own files by import: Claude loads it from the server, and ChatGPT's copy is added to its plugin by hand. What does carry in full is everything the tools do: each reply states the consequence in numbers, and each refusal names the setting and the next move.

### The tools

The chat's list without its trades, plus three reads, the thesis save and the analyst tools: 25, each named and described as its agent sees it today. Beside them `show`, which draws a read and is on no agent's list, and the panel's own click.

| | Tools | PR |
|---|---|---|
| Read | `get_analysts`, `get_positions`, `get_stocks`, `get_trades`, `get_playbooks`, `get_market_context`, `get_writeups`, `get_sec_filings`, `get_news`, `get_settings`, `get_discovery`, `read_knowledge_library` | 1 |
| Draw a read | `show`, with the read's name and its arguments | after 5 |
| Change a stock | `write_note`, `edit_triggers`, `set_conviction`, `set_catalyst_date`, `watch_stock`, `pass_on_stock`, `stop_watching`, `watch_again` | 2 |
| A thesis by the Writer | `dispatch_thesis_research`, `wait_for_thesis_refresh` | 2 |
| A thesis written outside | `submit_thesis`, the Writer's own save | 4 |
| An analyst | `suggest_new_analyst`, the builder's `suggest_config`; `suggest_analyst_change`, the editor's, with the analyst named. `save_analyst` is the panel's click | 5 |
| Left out, the owner's call | `place_trade`, `sell`, `add`; approving or declining a proposal | |
| Not carried | `web_search` (the app has its own), `ask_question` (the app asks in its own words) | |

- **An app can't end a buy.** In the chat, `stop_watching`, and `pass_on_stock` on a watched stock, withdraw a buy still waiting for you and cancel an approved one that hasn't filled. From an app both are refused before anything changes, with the reason: the buy is yours to answer in Hindsight, then the app can stop the watch. The refusal is where a watch's buys are withdrawn and cancelled (`lib/proposals/watch-ends.ts`), so every tool that gets there from an app meets it. Its other way there is a Stop watching line, which ends the buy when it fires: while a buy waits, an app can't add, change or take off one, a playbook's own included, or move the event date one counts from. A line saved while no buy waited, that later ends a buy an analyst proposes, is the trigger doing its job.
- **No trade can start here.** The server's list has no tool that buys, sells, adds, withdraws or answers a proposal. `get_trades` still reads the queue, and a waiting proposal draws as its card with a link that opens it in Hindsight, where you answer it.
- **A trigger is part of a thesis, so `edit_triggers` stays.** A buy trigger written from outside trades nothing by itself: when it fires, the stock's analyst looks and decides, and its trade goes through your approval switch, as for a trigger the chat writes. An Auto trigger trades with no analyst deciding, so from an app every one is yours, a sale included: it can't set one, or change, override or remove one. A trigger you set is yours too, as it is from an analyst.
- **It changes only the account it is connected to.** A write to a stock or an analyst on the other account is refused, with where you change the connection's account. The reads of analysts and stocks list both accounts, each marked, as the chat's do; cash, positions and trades are the connection's.
- **Three new stocks a day go to the Writer from an app,** as from the Portfolio Manager's run: each is a paid run.
- **Two ways to a thesis.** The outside model can send a stock to the Writer with what it found. Or it can write the thesis itself and save it with `submit_thesis`: the form the Writer fills, run through the Writer's save and every check on it (`lib/agent/run-thesis-writer.ts`), so there is still one save. Its reply lists the stock's triggers as saved and anything refused, as the Writer reads it. Its lines are on the app's day, never on a Writer's run, so Activity and the thesis say the app wrote it. What it does not get is the Writer's training (`writer.md`, `research-rules.md`): the app has the tool's description and fields, and `get_playbooks`, `get_stocks` and `read_knowledge_library` to read. Offering that text to the app is the owner's call, once there are saved theses to judge.
- **An analyst is saved on your click.** The model suggests a new analyst or a change, the view shows it side by side as the builder's panel does, and Create or Apply is yours: an analyst's sizes and universe are your settings. The save needs the sealed draft, which only the panel is given, and takes it once. An app the owner connected with Read only off is trusted not to hand it to its model.
- Each tool tells the app whether it only reads. The app uses that to decide when to ask you before a call. The list of tools that write is `writes`, in `lib/agent/tool-writes.ts`.
- Claude ends a call at 240 seconds, and the Writer takes 3 to 4 minutes. The send returns at once, as now. The wait takes the caller's limit from the tool context (180 seconds here), and its answer says the Writer is still working and to call again.
- The model reads text, as our agents do (`forModel`). The rows a view draws travel beside it where only the view sees them, so no fact is sent to the model twice. Next March's change to the result shape then touches one file, the adapter.

### The owner's yes

In the chat, an edit your setting keeps for you (lowering a floor) pauses and asks, with Approve and Deny (`lib/agent/owners-yes.ts`). The protocol has the same thing: the call returns a question, the app shows it to you, and your answer comes back with the retried call. It works only for an app on the 2026-07-28 revision that says it can ask: the older handshake keeps nothing between requests, so the question can't come back. An answer counts once: it is bound to the stock's Activity as it stood, which the change adds a line to. Where an app can't ask, the tool's own refusal stands, as in every other run, with a line that the owner can make the change here.

### The views

One small bundle (React, the app's Tailwind tokens, built to a single HTML file), with the same closed set the run page has, picked by the tool's `ui` exactly as `ToolCallRow` picks:

| View | What it draws | From |
|---|---|---|
| The rows | Text, the one table of stocks, trades or positions, and a waiting proposal's card with a link to answer it in Hindsight | `ToolUIRenderer` |
| The thesis | The thesis card, opening full screen as the thesis sheet | `ThesisCardRenderer` |
| The analyst | A new analyst or a change to one, with Create or Apply | `ConfigPreviewRenderer` |

A read answers in words, and one tool, `show`, draws it. Before that nearly every tool named the view, so an app drew Hindsight's card and its model, holding the same text, wrote its own under it, and a long piece of research drew every read. OpenAI's docs ask for the same split: only the tool that renders names the view. Two choices are ours. `show` takes the read's arguments and makes the read itself, where OpenAI's examples hand the drawing its data, so the model never copies a price or a trigger. And it answers the model with one line, not the text. A tool that changes something still draws what it saved, and so do the tools of use only with one: an analyst's draft, for the owner's click, and the wait for the Writer, a line that says whether it has finished.

Today those three renderers import Next's links, the chat's runtime and cookie-based calls, so they can't be bundled as they are. Each is split once into the part that draws from its data alone, and a thin shell. The app's shell keeps the Next links and the chat runtime. The view's shell opens a link through the host app and sends a click as a server action. The run page and the outside views then draw from the same component, so they can't drift. No new renderer is added.

## 4. What this does not do

- It does not make ChatGPT's model an agent we trained. Its advice is its own; our tools, settings and approval switch are what hold.
- It has no tool that makes, changes, approves or declines a trade.
- It does not let any model change a setting or lower a floor without your answer.
- It adds no trading rule, no field on a stock, a playbook or a trigger, and no condition on what an agent may decide.

## 5. How it is checked

No paid scoring: nothing an agent is sent changes.

- **Same words both ways.** One test calls each tool through the engine's path and through the MCP adapter and compares the description, the fields and the model's text. Every existing tool test passes unchanged.
- **The tool list is pinned.** A test like `tool-definitions-stable.test.ts` fails when a tool's outside name, fields or read-only mark changes without the guide.
- **The protocol.** The official conformance suite and the MCP Inspector run against the real route on this machine, with stand-in tools and a stand-in sign-in. A preview deploy sits behind Vercel's own login, so they can't reach one.
- **Sign-in.** A token for another audience, an expired one, a disconnected app and a view-only member are each refused, in tests.
- **The real apps.** Once the owner has switched sign-in on, each part is walked through in ChatGPT and Claude from a written list. That is the first time the open facts in §8 are answered.

## 6. The PRs

One job each, merged in this order. Each is built by its own session and reviewed fresh before it comes to the owner.

| PR | Layer | What it does | Done when |
|---|---|---|---|
| 1 | a tool, an owner's setting | The server at `/mcp`, sign-in through Supabase, the Connections rows, the reads | ChatGPT and Claude, asked about the book, answer right |
| 2 | a tool | The changes to a stock and the Writer; the day's run on `/runs`; the owner's yes | A note, a trigger edit and a research send made from outside show in Activity and on the run |
| 3 | a tool | The view bundle: the rows and the thesis | The tables and the thesis draw in both apps, and the run page is unchanged |
| 4 | a tool | A thesis written outside, saved through the Writer's save | A thesis written in ChatGPT is on the watchlist with its playbook's triggers; one that breaks a rule is refused with the fix |
| 5 | a tool | A new analyst, or a change to one, with Create or Apply | An analyst built and one edited from outside, each saved on the owner's click |

The chat's longer advice text is offered as a skill (the guide's "What an app is taught"). Later, judged on live conversations first: a framed page of the app, and the terminal client once Supabase allows it.

The guide gets a page (`docs/guide/concepts/connected-apps.md`) and a line in the architecture's "One place for each thing" in the PR that makes each true.

**Before the first use**, the owner switches on the OAuth server in the Supabase dashboard and names the consent page's address there, then adds the server's address in ChatGPT and in Claude. The steps are in the guide page. Until then nothing can sign in, so the build is proved by its tests and the protocol's own checks, and by the real apps only once those switches are on.

## 7. Why this won't need redoing

- It is built on the current revision and the libraries that serve both it and the older handshake, not on sessions or the old SDK.
- The spec changes every six months. What changes lands in one adapter file and one library upgrade, because the tools, their words and the views don't know the protocol.
- Sign-in sits behind one function. Moving to another sign-in server is that function and one published address; you connect again.
- The views use only the standard extension, with no ChatGPT-only code, so the same bundle draws in any app that adopts it.
- A tool added to the chat is added here by naming it in one list.

## 8. What is not known yet (the first real connection answers these)

- Whether your ChatGPT plan can add a custom server with tools that write (a note, a thesis). OpenAI's help page names only Business and Enterprise; Plus and Pro are unclear.
- Whether each app's model calls `show` when you ask to see something, and leaves out what it drew.
- Whether each app asks the owner's question (the protocol's way) today, and how it looks.
- Whether Claude offers your organization a framed page.
- Any limit on the number of tools or the size of the view.

## 9. What the owner decided (Dec 28, 2026)

1. **Sign-in is Supabase's own.** No new vendor and nothing new to pay for (§10).
2. **No trades from outside.** No tool that makes or changes a trade, and no approving or declining.
3. **Theses are writable from outside:** created and edited, through the Writer's save, and by sending a stock to the Writer.
4. **Analysts are writable from outside:** created and edited, each saved on the owner's click.

Still open: which ChatGPT plan the owner is on (§8).

## 10. Sign-in: Supabase's own

Supabase Auth can act as the sign-in server for outside apps (its OAuth 2.1 server, in beta since Nov 2025, at no charge). Your login stays as it is. We build one page, the consent screen that says which app is asking and takes your yes.

The first draft of this plan picked WorkOS, for one reason: the token Supabase hands ChatGPT or Claude is your ordinary user token, not one made only for our server. Checked against the database on Dec 28, that matters little here:

- All 46 tables are locked to a user token. The two exceptions let you read your own positions and their events, which the server lets the app read anyway. Nothing can be written.
- The app's own pages and routes now refuse it. The first draft said they already did, because they take the browser's cookie and not a token. That was wrong: the cookie holds the same kind of token, so an app could have put its own in one and used the whole web app. `getSessionUser` (`lib/auth/session.ts`) now turns away a token issued to an app.
- Supabase's own sign-in service refuses it too, since its version 2.198 (this project runs 2.200). It can't change the email or password, approve or remove a connected app, or touch another way of signing in. It can still read the user's record there: the email, the profile and how they sign in. Supabase calls that temporary. Supabase says so in that version's release notes, not yet in its guides, and there is no setting to switch.
- With no trade tool on the server, the most a token can do through us is what §3 lists.

What Supabase's server lacks today, and what each costs:

| Missing | What it means | What we do |
|---|---|---|
| The new way apps register (CIMD). Issue open; an outside contributor's PR is unmerged | ChatGPT and Claude register the older way, which the standard keeps until mid-2027 at the earliest | Nothing now. When Supabase ships it, it is a switch. If it hasn't by the time the old way is removed, the sign-in server is swapped behind the one function |
| A token that names our server as its audience | The token is a general one (above) | The server checks the token's signature, its user and the app it was issued to, and the connection's row, on every call. Supabase's docs do describe a way to set the audience per app, a Custom Access Token Hook. It isn't built: the hook runs on every sign-in, yours included, and these checks already refuse every token it would |
| Scopes of our own | Supabase can't mark a token read-only | "Read only" is the connection's own setting, checked by the server |
| Any port for a terminal app's sign-in | Claude Code in the terminal can't connect. ChatGPT and Claude on the web, desktop and phone can | Nothing; it comes when Supabase ships it |

Supabase signs with an asymmetric key, which this project already has, so the server checks a token against Supabase's public key, as `getSessionUser` does for the session.

Supabase also remembers a yes and answers the same app's next ask by itself. So Disconnect ends the access here first and then takes the yes back at Supabase, and the consent page clears one left standing and asks for one more try.

## 11. Sources

- Spec and roadmap: modelcontextprotocol.io/specification/2026-07-28 (changelog, server/tools, basic/authorization), modelcontextprotocol.io/development/roadmap
- Libraries: github.com/modelcontextprotocol/typescript-sdk, github.com/vercel/mcp-handler, vercel.com/docs/mcp/build/nextjs, github.com/modelcontextprotocol/ext-apps
- Claude: claude.com/docs/connectors/building (authentication, elicitation, skills, mcp-apps, review-criteria), claude.com/docs/connectors/custom/add-unlisted
- ChatGPT: developers.openai.com/apps-sdk (reference, build/auth, build/chatgpt-ui for one tool that renders, mcp-apps-in-chatgpt, app-submission-guidelines), developers.openai.com/plugins/build/mcp-server, help.openai.com/en/articles/12584461
- Sign-in: supabase.com/docs/guides/auth/oauth-server (token-security for the hook), github.com/supabase/auth release v2.198.0 (what an app's token is refused), issues 2850, 2610, 2977, 2703, 2944; workos.com/docs/authkit/mcp
- WebMCP: developer.chrome.com/docs/ai/webmcp
- Tool design: anthropic.com/engineering/writing-tools-for-agents, developers.openai.com/plugins/plan/tools
