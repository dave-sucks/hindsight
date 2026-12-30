# ChatGPT and Claude

**You can ask about your desk from ChatGPT or Claude.** Connect one once, and its model reads your analysts, stocks, trades and account with the same tools the chat here uses. If you turn Read only off, it can also change a stock's thesis, much as the chat can, and draft an analyst for you to save.

It cannot buy, sell, add, answer a proposal, or change one that waits. Those stay in Hindsight.

## What a connected app can do

It makes a call, Hindsight runs it, and the app's model gets the same words our own [chat](../agents/chat.md) gets. Nothing is copied into the app ahead of time: it sees what it asks for, when it asks.

The app's model is its own. It is not one of our analysts, it hasn't read our instructions beyond a short note on what Hindsight is, what to read first, how to advise and what it can change, and [how our chat advises you](#what-an-app-is-taught) where the app loads it, and its opinion of a stock is only that. A trade still starts with an analyst and ends with your answer ([Approvals](approvals.md)).

With Read only on, it only reads:

| The app can read | The tool it calls |
|---|---|
| Your analysts | `get_analysts` |
| The account and its positions | `get_positions` |
| One stock, or a screen of many | `get_stocks` |
| Trades, and the proposals waiting for you | `get_trades` |
| The playbooks | `get_playbooks` |
| The market | `get_market_context` |
| The write-ups: the market digest, the 8 PM digest, the weekly and monthly reviews | `get_writeups` |
| SEC filings | `get_sec_filings` |
| The news | `get_news` |
| Your settings | `get_settings` |
| What discovery found | `get_discovery` |
| The library of trading styles and sources | `read_knowledge_library` |

A read answers the app's model in words. To put one on your screen it calls `show`, which draws any read in the table ([what you see](#what-you-see-in-the-chat)).

With Read only off, it can also change a stock, under the chat's rules and a few stricter ones ([below](#what-stays-yours)):

| The app can change | The tool it calls |
|---|---|
| Write your note on a stock, on several, for one analyst or for the account | `write_note` |
| Add, edit or take off a stock's triggers | `edit_triggers` |
| A stock's conviction, or its outlook | `set_conviction` |
| The date of a stock's next event | `set_catalyst_date` |
| Start a watch | `watch_stock` |
| Pass on a stock | `pass_on_stock` |
| Stop a watch | `stop_watching` |
| Watch a stock again after we passed on it, stopped or sold | `watch_again` |
| Write a stock's whole [thesis](theses.md) itself | `submit_thesis` |
| Send a stock to the [Writer](../agents/writer.md) | `dispatch_thesis_research` |
| Wait for the Writer's result, about three minutes at a time | `wait_for_thesis_refresh` |

It can also draft an [analyst](analysts.md), which saves nothing until you click:

| The app can draft | The tool it calls |
|---|---|
| A new analyst | `suggest_new_analyst` |
| A change to one you have | `suggest_analyst_change` |

### What stays yours

Nothing an app writes buys or sells unless you or one of our analysts decides it, and it changes only the account you connected it to.

- **It changes one account.** A stock or an analyst on the other account is refused, and the app is told that you can move it in Settings → Connections. A stock we hold is on the account its shares are in; any other is on its analyst's. A note to every run is read on both accounts, so an app connected to one can write it only while no analyst trades the other. Your own Twin setting is the one thing that reaches across: a new thesis for a Live analyst is also written for its Paper twin ([below](#what-it-writes)).
- **A stock with a buy under way stays watched.** While a buy waits for your answer, or one you approved hasn't filled, the app can't stop the watch, pass on the stock, or add, change or take off its Stop watching line (a move to another playbook included), nor move the event date such a line counts from. It is told why, and that the buy is yours to answer here first. A Stop watching line it saved while no buy waited is a trigger like any other: if it fires later, it ends the watch, and with it a buy an analyst has proposed since.
- **An Auto trigger is yours.** Auto trades with no analyst deciding, so an app can't set it on any trigger, a sale included. Nor can it change, override or take off one that is Auto, or move the event date one counts from. Every trigger it writes is Send to Agent, or Flag for Review on a review: the stock's analyst looks when it fires, and its trade goes through your approval switch. A playbook's own triggers come with the playbook, as they are set in Settings.
- **A trigger you set yourself is yours too.** The app may only tighten your floor.
- **What your settings keep for you, it asks you.** Lowering a floor is one. An app that can show you the question does, with Approve and Deny, and your answer counts for that one change, once: the same call sent again asks you again. An app that can't is refused, and you make the change here.
- **Three new stocks a day go to the Writer.** Each is a paid run. The fourth is refused until tomorrow, or you send it from here. A rewrite of a stock an analyst already covers doesn't count, nor does a thesis the app writes itself.

### What it writes

- **Its note is saved as yours.** The app's model is told to write a note only in your words, when you ask, and the analyst reads your notes first.
- **A thesis it writes itself is its model's own work.** You can talk a stock through in ChatGPT and have it save the thesis for one of your analysts: a new watch, or a rewrite of a stock that analyst watches or holds. It is saved the way the Writer's is: the same parts, the same checks, the analyst's own playbooks, and the playbook's triggers priced from the chart. One that breaks a rule isn't saved, and the app is told what to fix. What it hasn't had is the Writer's instructions on how to research and judge a stock, so read it as the app's view. The reply names each field it changed, and the stock's Activity names the app. When the analyst has a twin ([Analysts](analysts.md)), a new thesis is written for the twin too, as the Writer's is, and the reply says so, or why it wasn't; a rewrite isn't, nor is a trigger the app changes afterwards. While a buy waits on the stock, or an Auto trigger would have to go, a rewrite that moves it to another playbook isn't saved; one that keeps its playbook is.
- **An analyst is saved on your click.** The draft is shown in the chat ([what you see](#what-you-see-in-the-chat)), a change beside what the analyst is now, with **Create analyst** or **Apply changes**. Your click saves it as the same button in Hindsight does. For a change it saves only the fields the panel shows, so a setting you changed here since the draft stays as you left it. The save needs the sealed draft, which Hindsight gives only to the panel. An app you connected with Read only off is trusted not to hand it to its model. A draft saves once, and one more than a day old has to be asked for again. Where an app shows no panel, you do it in Hindsight: the app gives you the page.

## The app's day on the runs page

Everything an app calls in one New York day is one run, listed on the Agents page's [Runs tab](/agents) as "ChatGPT · Dec 28", reads included. Open it to see each call: what the app asked for and what came back, with your answer where it asked you one. It opens on the day's latest 15 calls; **Earlier calls**, above them, adds the 15 before, until you reach the day's first. A day with no calls has no run, and Paper and Live are separate runs.

What you and the app said to each other stays in the app; Hindsight never sees it. So the page only reads, with no message box: you go on with the conversation there. A line on a stock's Activity opens the app's run, and a review names the app ("Reviewed by ChatGPT"). A watch an app starts is marked as added by you, since it adds one when you ask.

## What you see in the chat

Ask to see something ("show me the NVDA thesis", "show my trades") and ChatGPT or Claude draws it as Hindsight does, with the same tables and rows you see on a run's page: your stocks with their prices and triggers, the trades, the market. The app's model is told it is on your screen, so it adds its own answer and doesn't write the same thing out again.

What it reads to think is not drawn. A long piece of research can make many reads, and none of them fills the chat. What it changed is drawn, and so is an analyst it drafts. While it waits for the Writer, a line says whether the thesis is finished.

- **A stock's row opens its thesis,** in full screen where the app has one. **Back** returns to the list.
- **A thesis the app saves** is one line, "Wrote theses · 1", that opens to its card.
- **A trade waiting for you** is shown with its reason and an **Open in Hindsight** button. You answer it there, never in the chat.
- **A change to an analyst** says which analyst it is and whether it trades Paper or Live, then shows each field that changes, before and after. Untick a field to leave it as it is.
- **A new analyst** is a card with its strategy, playbooks by name, trade size, most positions, stocks to watch and any sectors. To change a value, ask the app for another draft, or create it and change it in its Settings. What the draft doesn't name starts at the usual defaults: buys only (never short), $8,000 a trade, 5 positions at most, $16,000 at most in one stock, the Paper account, a run every weekday, email alerts on, and a widest stop of 8% under the buy.
- **Once an analyst is saved,** a line says so with a button to it.
- **Light or dark** follows the app. The picture is a snapshot from when it was asked: prices in it don't move.

An app that doesn't draw views gets the same answers in words.

## What an app is taught

Every app gets the short note when it connects. There is one longer text, a **skill**: something an app's model loads when a question calls for it, and leaves alone when none does.

The skill is **advising-the-owner**. It is how our own [chat](../agents/chat.md) is trained to advise you: a call changes only when a fact does, every trade comes with what it does to your whole account, a stock is judged before its price and its order, a waiting trade is judged on the stock, your notes stay in your words. Its words are the chat's own, from the same files, so a change to how the chat advises changes the skill too. It opens with the few things that differ for an app: it can't trade, and it has to make the reads itself. The chat's parts on being pinned to one analyst and on how its replies look are left out.

An app gets it on any connection, Read only included. Loading it is the app's choice: it is taught, not made to follow.

This is not the skill a [situation](situations.md) has in Hindsight, which is the short text that comes with a stock that needs an answer today.

**Claude loads it from Hindsight itself.** There is nothing to add. It needs a paid plan (Pro, Max, Ultra, Team or Enterprise) and a model that supports skills, picked by name: most chats left on Auto don't load them. A Team or Enterprise plan has to turn skills on first. It can take a day to show the first time, and a change can take hours. Claude may ask you before it loads it.

**ChatGPT needs it added once, by hand.** OpenAI doesn't say that ChatGPT loads a skill from a server, so you add the file to the Hindsight plugin you already made:

1. Open Hindsight's address with `/mcp/skills/advising-the-owner` on the end, like `https://coulda.app/mcp/skills/advising-the-owner`. It saves a file, `SKILL.md`.
2. Open [ChatGPT's plugins](https://chatgpt.com/plugins), open Hindsight, choose the **•••** menu, then **Edit**.
3. Add a skill and give it that file, or paste its text. Choose **Save and publish**, then start a new chat.

ChatGPT keeps the copy you gave it, so after the chat's training changes, do the same again with the new file. Don't use **Add ZIP file**: it makes a second plugin beside the one you have. OpenAI's help names Business, Enterprise, Healthcare and Edu for personal skills and doesn't mention Plus or Pro, so Edit may not offer a skill on those; ChatGPT then works from the short note alone.

## What you choose

Each app you connect has two settings, picked when you approve it and changed any time in Settings → Connections:

- **Account:** Paper or Live. The cash, the positions and the trades it reads are that account's, and it changes only that account's stocks and analysts. The lists of analysts and of their stocks show both accounts, each marked, as the chat's do. A new analyst starts on Paper, as it does in Hindsight, whichever you picked.
- **Read only:** on when you connect. The app is then offered only the reads. Off, it is offered the changes and the drafts above too.

**Disconnect** ends an app's access from its very next call. Only the account's owner and its editors can connect an app, change one or disconnect one.

## Before the first connection

One thing to switch on in the Supabase dashboard, once, in the Hindsight project, and a look at two others:

1. Go to **Authentication → URL Configuration** and check that **Site URL** is Hindsight's own address, the one you open the app at.
2. Go to **Authentication → OAuth Server** and turn the OAuth server on. Set **Authorization Path** to `/oauth/consent`. On the same page turn on **dynamic client registration**, which lets ChatGPT and Claude introduce themselves. Save.
3. Go to **Project Settings → JWT Keys**. The current key should be an ECC (P-256) one, and this project already has it, so there should be nothing to do. Only if the current key says Legacy HS256, choose **Rotate keys**. Nobody is signed out.

Until step 2 is done, no app can sign in.

## Connecting Claude

1. Open [Claude's connectors](https://claude.ai/customize/connectors) and choose **Add**, then **Add custom connector**.
2. Paste the server's address: Hindsight's address with `/mcp` on the end, like `https://coulda.app/mcp`. Name it Hindsight if it asks, and choose **Continue**.
3. Keep the sign-in options it marks as **Detected** and choose **Add**.
4. Choose **Connect**. The sign-in below opens.

On a Team or Enterprise plan, an owner adds it first under **Organization settings → Connectors**, then each person connects.

## Connecting ChatGPT

1. Open [ChatGPT's plugins](https://chatgpt.com/plugins), choose the plus button, then **Add custom MCP server**.
2. Give it a name and a line of description.
3. Under **Connection**, paste the same address, with `/mcp` on the end. Keep the sign-in it finds.
4. Tick **I understand and want to continue** and choose **Create as a plugin**. The sign-in below opens when it connects.

A personal Plus plan offers this, and draws Hindsight's view in the chat.

## What the first sign-in looks like

1. A Hindsight page opens. If you're signed out, it asks you to sign in first and then brings you back.
2. It asks **"Connect Claude to Hindsight?"**, with the name the app gave itself and the address you'll be sent back to. Any app can call itself anything, so the address is the part to check: `claude.ai` for Claude, `chatgpt.com` for ChatGPT. If you didn't just start this yourself, choose Deny.
3. Pick the account, leave **Read only** on, and choose **Approve**.
4. You land back in the app, connected. Ask it "What do I hold in Hindsight?" to try it.

The app is then listed in Settings → Connections, with when it last called.

If you disconnect an app and connect it again, you may see **"Connect once more"**: the old approval has just been cleared, and the next try asks you properly.

An app keeps the list of tools it read when it connected. After Hindsight gains a tool or a new look in the chat, an app can go on answering the old way: ChatGPT drew its own cards, not Hindsight's, until it was connected again. Refresh the connection in the app, or disconnect it and connect again, then start a new chat.

## Technical details

- **The address:** `app/mcp/route.ts`, at `/mcp`, which never changes. It speaks the Model Context Protocol, revision 2026-07-28 and the older handshake, through `mcp-handler`. No session is kept: each request is checked and answered on its own. A call from another site's page is refused (403).
- **The tools offered:** `MCP_TOOLS` in `lib/mcp/tools.ts`, a title each, and whether it can take off or write over something. The type refuses a tool that trades. Whether one only reads is `writes` in `lib/agent/tool-writes.ts`.
- **One way to run a tool:** `runTool` in `lib/agent/engine/calls.ts`, which an agent's up-front calls use too. `lib/mcp/server.ts` turns its answer into the protocol's: the model's text, and the full result, with the tool's name and arguments, under `hindsight/result` in `_meta`, which only a view reads. A read's reply carries it too: the thesis page in the view calls `get_stocks` itself.
- **Drawing a read:** `show` (`offerShow`, `lib/mcp/server.ts`), on no agent's list. It takes a read's name and that read's own arguments, runs it as the app's own call would, and hands the view that read's result. The model gets the first line of the read's summary, and that it is on the owner's screen. It draws what a Read only connection may read, on every connection. An app that says it draws no views isn't offered it.
- **A thesis the app wrote:** `submit_thesis`, `lib/agent/tools/submit-thesis.ts`. It finds the analyst's live thesis on the stock (or starts a new one, linked to the last), reads the stock, then calls the Writer's save (`thesisSave`, `lib/agent/run-thesis-writer.ts`), so there is one save and one set of checks. A thesis it creates then goes to `writeForTwin` in the same file, as the Writer's does at the end of its run. A new thesis hangs on its analyst's manual run, as a stock you add does; its lines are on the app's day. Which line counts as a write-up, for the date and price on the stock's page and on every agent's row, is `WRITE_UP_LINE` in `lib/thesis/written-up.ts`.
- **What draws in the chat:** one HTML page, `mcp-views/`, built by `npm run build:views` before every deploy, on the protocol's MCP Apps extension. `viewResource` (`mcp-views/resource.ts`) is the page, its address and the only outside hosts it may load (stock logos and site icons); `lib/mcp/server.ts` offers it and points at it `show` and each tool that draws its own reply (`drawsItself`, `lib/mcp/tools.ts`: one that changes something, or is of use only with one that does: an analyst's draft, the wait for the Writer) whose `ui` is one of `VIEW_LOOKS` (`mcp-views/contract.ts`), read by `lookOf` (`lib/agent/define-tool.ts`). It draws with the run page's own components (`mcp-views/src/View.tsx`; how they are shared is in [Agents](agents.md)). Each build has its own address; one from before a deploy gets today's page, so an old conversation still draws. Where the page isn't built, the tools answer in words alone. Every request writes one `[mcp]` log line (`logAsked`): the app, what it asked for, and whether it says it draws views. An app that never reads the page's address isn't drawing it, and one that hasn't listed the tools since a deploy is still on its old list. To look at it without an app: `mcp-views/dev/harness.ts`.
- **The day's run:** `lib/runs/app-run.ts` names it (one id per connection, account, book and New York day) and says its page takes no messages; `lib/mcp/day-run.ts` opens it on the first call and saves each call as a row of its own (`addToThread`, `lib/agent/run-thread.ts`), so the day's 500th call costs what its first did. A read that `show` drew is saved as that read, so the page draws it with the look it has there. A run's thread is read in one place, `loadSavedThread` in the same file (`threadOf` where the rows are already loaded): its saved thread, if it has one, then every row added to it, in order. The page reads an app's day a page at a time (`loadThreadPage`, the same file): the latest rows, then the ones before them through `lib/actions/earlier-calls.actions.ts` (`hooks/useEarlierCalls.ts`). A day from before each call had its own row is one saved thread, read whole and paged in memory.
- **The owner's yes:** `lib/mcp/ask.ts`, the protocol's own question (elicitation), for an app that speaks the 2026-07-28 revision and says it can ask. The tool decides when, as in the chat (`lib/agent/owners-yes.ts`). The question travels sealed with the call and the number of lines on the stock's Activity, so an answer already used no longer fits.
- **An analyst from outside:** `lib/mcp/analysts.ts`. The two drafts are the builder's and the editor's `suggest_config` (`lib/agent/tools/suggest-config.ts`), the editor's with the analyst named. The view gets the draft sealed (`sealed` on `ViewPayload`; `lib/mcp/seal.ts`, one connection, account and book, one day), and its click calls `save_analyst`, which takes only a sealed draft, once (a `RunEvent` of type `analyst_saved` on the day's run). The protocol marks that tool for the view alone; an app that ignored the mark, and also showed its model the view's part of a reply, could save without a click. On the 2026-07-28 revision, where each request says what the app supports, an app that draws no views gets neither the sealed draft nor the tool (`drawsViews`, `lib/mcp/server.ts`). A change is sealed cut to the fields that differ (`changesOnly`, `components/analysts/builder-config.ts`), by the same comparison that picks the panel's rows (`changedFields`). It saves through `lib/analyst-save.ts`, as Create and Apply in Hindsight do.
- **What an app may not do that the chat may:** `fromApp` on `ToolContext`. It carries how long the app waits for one call, which caps `wait_for_thesis_refresh`. Its other stops are each in the one place the thing is decided: whose account a stock or analyst is on (`onTheOtherAccount`, `lib/agent/analyst-scope.ts`), an Auto trigger and a Stop watching line under a buy (`appReason` in `lib/agent/triggers/ops.ts`; the event date they count from in `saveThesis`), a watch with a buy waiting or not yet filled (`lib/proposals/watch-ends.ts`), and the new stocks a day (`newStockRefusal`, `lib/agent/portfolio-manager/limits.ts`). A trigger the owner set is his from an app as from an analyst.
- **What the app is told:** `lib/mcp/instructions.md`: what Hindsight is, the reads, show and that nothing trades in its first 512 characters, which ChatGPT asks to hold what matters most, then how to advise and what a connection that may change things can change; 2,048 characters at most, which every app reads whole. How to draft an analyst is in the two drafts' own descriptions.
- **What the app is taught:** `lib/mcp/skills/<name>/SKILL.md`, a name, when to use it and a short opening, then the chat's own files by the same `@file.md` import (`withImports`, `lib/agent/engine/instructions.ts`). `how-you-advise.md` is the chat's sections on advising, waiting trades, notes, research, a list of stocks and the record, which `chat.md` imports too. `lib/mcp/skills.ts` puts it together and serves it over the protocol's skills extension (`io.modelcontextprotocol/skills`) through the SDK, which adds the size and digest; an app on the older handshake sees it among the resources. The same file for ChatGPT is `app/mcp/skills/[name]/route.ts`, open to anyone with the address, since the text is in our public repository and holds nothing of yours. The `[mcp]` log line names `skills/list` and `skills/get`, so an app that never loads it shows.
- **Who is calling:** `loadCaller` in `lib/mcp/context.ts`, from the token (`readToken`, `lib/mcp/sign-in.ts`, checked against Supabase's public key), the member's account and role, and the connection. A missing or disconnected connection, or one on another account, is a 401.
- **The connection:** `McpConnection` in `prisma/schema.prisma`, one row per member and app.
- **Approving:** `app/oauth/consent/`, over `lib/mcp/consent.ts` and `lib/actions/mcp-connections.actions.ts`. Settings: `components/settings/ConnectedAppsCard.tsx`.
- **Where an app learns to sign in:** `/.well-known/oauth-protected-resource/mcp` (`lib/mcp/resource.ts`), which names Supabase's sign-in server.
- **A token issued to an app opens nothing else here:** `getSessionUser` (`lib/auth/session.ts`) refuses one, so it can't be used as a browser's session. Supabase's own sign-in service refuses it too: it can't change your email or password, or approve or remove a connected app. The one thing it can do there is read your user record, such as your email and how you sign in.
- **Tests:** `lib/mcp/door.test.ts`, `lib/mcp/changes.test.ts`, `lib/mcp/submit-thesis.test.ts`, `lib/mcp/analysts.test.ts`, `mcp-views/view.test.ts`, `lib/actions/mcp-connections.test.ts`.
