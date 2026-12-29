# ChatGPT and Claude

**You can ask about your desk from ChatGPT or Claude.** Connect one once, and its model reads your analysts, stocks, trades and account with the same tools the chat here uses.

It cannot buy, sell, add, or answer a proposal. Those stay in Hindsight.

## What a connected app can do

It asks for a read, Hindsight runs it, and the app's model gets the same words our own [chat](../agents/chat.md) gets. Nothing is copied into the app ahead of time: it sees what it asks for, when it asks.

The app's model is its own. It is not one of our analysts, it hasn't read our instructions beyond a short note on what Hindsight is and what to read first, and its opinion of a stock is only that. A trade still starts with an analyst and ends with your answer ([Approvals](approvals.md)).

Everything offered today only reads:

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

## What you choose

Each app you connect has two settings, picked when you approve it and changed any time in Settings → Connections:

- **Account:** Paper or Live. The app reads that one and not the other.
- **Read only:** on when you connect. Today it changes nothing, because every tool only reads. When tools that edit a thesis or an analyst are added, an app gets them only if you turn Read only off.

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
- **The tools offered:** `MCP_TOOLS` in `lib/mcp/tools.ts`, a name and a title each. The type refuses a tool that trades. Whether one only reads is `writes` in `lib/agent/tool-writes.ts`.
- **One way to run a tool:** `runTool` in `lib/agent/engine/calls.ts`, which an agent's up-front calls use too. `lib/mcp/server.ts` turns its answer into the protocol's: the model's text, and the full result under `hindsight/result` in `_meta` for a view to draw.
- **What the app is told:** `lib/mcp/instructions.md`.
- **Who is calling:** `loadCaller` in `lib/mcp/context.ts`, from the token (`readToken`, `lib/mcp/sign-in.ts`, checked against Supabase's public key), the member's account and role, and the connection. A missing or disconnected connection, or one on another account, is a 401.
- **The connection:** `McpConnection` in `prisma/schema.prisma`, one row per member and app.
- **Approving:** `app/oauth/consent/`, over `lib/mcp/consent.ts` and `lib/actions/mcp-connections.actions.ts`. Settings: `components/settings/ConnectedAppsCard.tsx`.
- **Where an app learns to sign in:** `/.well-known/oauth-protected-resource/mcp` (`lib/mcp/resource.ts`), which names Supabase's sign-in server.
- **A token issued to an app opens nothing else here:** `getSessionUser` (`lib/auth/session.ts`) refuses one, so it can't be used as a browser's session. Supabase's own sign-in service refuses it too: it can't change your email or password, or approve or remove a connected app. The one thing it can do there is read your user record, such as your email and how you sign in.
- **Tests:** `lib/mcp/door.test.ts`, `lib/actions/mcp-connections.test.ts`.
