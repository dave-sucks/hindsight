# ChatGPT and Claude

**You can ask about your desk from ChatGPT or Claude.** Connect one once, and its model reads your analysts, stocks, trades and account with the same tools the chat here uses. If you turn Read only off, it can also change a stock's thesis the way the chat can.

It cannot buy, sell, add, answer a proposal, or change one that waits. Those stay in Hindsight.

## What a connected app can do

It makes a call, Hindsight runs it, and the app's model gets the same words our own [chat](../agents/chat.md) gets. Nothing is copied into the app ahead of time: it sees what it asks for, when it asks.

The app's model is its own. It is not one of our analysts, it hasn't read our instructions beyond a short note on what Hindsight is and what to read first, and its opinion of a stock is only that. A trade still starts with an analyst and ends with your answer ([Approvals](approvals.md)).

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

With Read only off, it can also change a stock, each change under the same rules and refusals as in the chat:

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
| Send a stock to the [Writer](../agents/writer.md) | `dispatch_thesis_research` |
| Wait for the Writer's result, about three minutes at a time | `wait_for_thesis_refresh` |

Four things to know about those:

- **A stock with a buy under way stays watched.** While a buy waits for your answer, or one you approved hasn't filled, the app can't stop the watch or pass on the stock. It is told why, and that the buy is yours to answer here first.
- **A trigger can lead to a trade later.** When one fires, it does what it says: the stock's analyst looks, or a sale set to Auto sells. Every trade still goes through your approval switch. Making a buy, add or trim Auto is yours alone, in Hindsight. So is changing a trigger you set yourself: the app may only tighten your floor.
- **What your settings keep for you, it asks you.** Lowering a floor is one. An app that can show you the question does, with Approve and Deny, and your answer counts for that one change. An app that can't is refused, and you make the change here.
- **Its note is saved as yours.** The app's model is told to write a note only in your words, when you ask, and the analyst reads your notes first.

## The app's day on the runs page

Everything an app calls in one New York day is one run, listed on the Agents page's [Runs tab](/agents) as "ChatGPT · Dec 28", reads included. Open it to see each call: what the app asked for and what came back, with your answer where it asked you one. A day with no calls has no run, and Paper and Live are separate runs.

What you and the app said to each other stays in the app; Hindsight never sees it. So the page only reads, with no message box: you go on with the conversation there. A stock's Activity says a change came from the chat, and opens the app's run.

## What you choose

Each app you connect has two settings, picked when you approve it and changed any time in Settings → Connections:

- **Account:** Paper or Live. The app reads that one and not the other.
- **Read only:** on when you connect. The app is then offered only the reads. Off, it is offered the changes above too.

**Disconnect** ends an app's access from its very next call. Only the account's owner and its editors can connect an app, change one or disconnect one.

## Before the first connection

One thing to switch on in the Supabase dashboard, once, in the Hindsight project, and a look at two others:

1. Go to **Authentication → URL Configuration** and check that **Site URL** is Hindsight's own address, the one you open the app at.
2. Go to **Authentication → OAuth Server** and turn the OAuth server on. Set **Authorization Path** to `/oauth/consent`. On the same page turn on **dynamic client registration**, which lets ChatGPT and Claude introduce themselves. Save.
3. Go to **Project Settings → JWT Keys**. The current key should be an ECC (P-256) one, and this project already has it, so there should be nothing to do. Only if the current key says Legacy HS256, choose **Rotate keys**. Nobody is signed out.

Until step 2 is done, no app can sign in.

## Connecting Claude

1. Open [Claude's connectors](https://claude.ai/customize/connectors) and choose **Add**, then **Add custom connector**.
2. Paste the server's address: Hindsight's address with `/mcp` on the end, like `https://hindsight-stocks.vercel.app/mcp`. Name it Hindsight if it asks, and choose **Continue**.
3. Keep the sign-in options it marks as **Detected** and choose **Add**.
4. Choose **Connect**. The sign-in below opens.

On a Team or Enterprise plan, an owner adds it first under **Organization settings → Connectors**, then each person connects.

## Connecting ChatGPT

1. Open [ChatGPT's plugins](https://chatgpt.com/plugins), choose the plus button, then **Add custom MCP server**.
2. Give it a name and a line of description.
3. Under **Connection**, paste the same address, with `/mcp` on the end. Keep the sign-in it finds.
4. Tick **I understand and want to continue** and choose **Create as a plugin**. The sign-in below opens when it connects.

Whether a personal ChatGPT plan offers this isn't certain: OpenAI's help page names its business plans. If the button isn't there, that is why.

## What the first sign-in looks like

1. A Hindsight page opens. If you're signed out, it asks you to sign in first and then brings you back.
2. It asks **"Connect Claude to Hindsight?"**, with the name the app gave itself and the address you'll be sent back to. Any app can call itself anything, so the address is the part to check: `claude.ai` for Claude, `chatgpt.com` for ChatGPT. If you didn't just start this yourself, choose Deny.
3. Pick the account, leave **Read only** on, and choose **Approve**.
4. You land back in the app, connected. Ask it "What do I hold in Hindsight?" to try it.

The app is then listed in Settings → Connections, with when it last called.

If you disconnect an app and connect it again, you may see **"Connect once more"**: the old approval has just been cleared, and the next try asks you properly.

## Technical details

- **The address:** `app/mcp/route.ts`, at `/mcp`, which never changes. It speaks the Model Context Protocol, revision 2026-07-28 and the older handshake, through `mcp-handler`. No session is kept: each request is checked and answered on its own. A call from another site's page is refused (403).
- **The tools offered:** `MCP_TOOLS` in `lib/mcp/tools.ts`, a title each, and whether it can take off or write over something. The type refuses a tool that trades. Whether one only reads is `writes` in `lib/agent/tool-writes.ts`.
- **One way to run a tool:** `runTool` in `lib/agent/engine/calls.ts`, which an agent's up-front calls use too. `lib/mcp/server.ts` turns its answer into the protocol's: the model's text, and the full result under `hindsight/result` in `_meta` for a view to draw.
- **The day's run:** `lib/runs/app-run.ts` names it (one id per connection, account, book and New York day) and says its page takes no messages; `lib/mcp/day-run.ts` opens it on the first call and adds each call to its thread.
- **The owner's yes:** `lib/mcp/ask.ts`, the protocol's own question (elicitation), for an app that speaks the 2026-07-28 revision and says it can ask. The tool decides when, as in the chat (`lib/agent/owners-yes.ts`).
- **What an app may not do that the chat may:** `fromApp` on `ToolContext`. It carries how long the app waits for one call, which caps `wait_for_thesis_refresh`. The save (`saveThesis`) gives an app no more say over triggers than an analyst has: Auto on a buy, add or trim is the owner's, and so is a trigger he set. A watch with a buy waiting or not yet filled is kept (`lib/proposals/watch-ends.ts`).
- **What the app is told:** `lib/mcp/instructions.md`.
- **Who is calling:** `loadCaller` in `lib/mcp/context.ts`, from the token (`readToken`, `lib/mcp/sign-in.ts`, checked against Supabase's public key), the member's account and role, and the connection. A missing or disconnected connection, or one on another account, is a 401.
- **The connection:** `McpConnection` in `prisma/schema.prisma`, one row per member and app.
- **Approving:** `app/oauth/consent/`, over `lib/mcp/consent.ts` and `lib/actions/mcp-connections.actions.ts`. Settings: `components/settings/ConnectedAppsCard.tsx`.
- **Where an app learns to sign in:** `/.well-known/oauth-protected-resource/mcp` (`lib/mcp/resource.ts`), which names Supabase's sign-in server.
- **A token issued to an app opens nothing else here:** `getSessionUser` (`lib/auth/session.ts`) refuses one, so it can't be used as a browser's session. Supabase's own sign-in service refuses it too: it can't change your email or password, or approve or remove a connected app. The one thing it can do there is read your user record, such as your email and how you sign in.
- **Tests:** `lib/mcp/door.test.ts`, `lib/mcp/changes.test.ts`, `lib/actions/mcp-connections.test.ts`.
