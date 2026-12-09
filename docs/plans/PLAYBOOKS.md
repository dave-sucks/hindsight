# How playbooks work

The one page for what a playbook is, how a stock gets one, and what an agent may do with it. The code follows this
page; where they disagree, the code is the bug.

## 1. A playbook is a strategy and its triggers. Nothing else.

**Its words**, what you and every agent read:

| Part | What it says |
|---|---|
| Name | What we call it |
| What it is | The plan in a sentence or two (how it's bought, how it's sold, how long it's held), then why it works |
| What qualifies | What a stock must be for this playbook, each with its number |
| How to read it | How to tell it's working or failing, and how to tell one thing from another |
| Its rules | Size, adds, reports, how the floor moves, after a sale |
| What it expects | What a buy on it expects, and by when (priced at the buy; nothing trades on it) |

**Its triggers**, what it is looking for. Each one is:

| Part | What it says |
|---|---|
| Condition | What must happen ("closes above the base's high on 1.5× volume") |
| Action | Buy, add, trim, sell, review, or stop watching |
| Reason | Why it's there, in a sentence the agent reads when it fires |
| On fire | Auto, Send to Agent, or Flag for Review |
| Trim size | On a trim: how much |
| Floor line | On the floor: the chart line it goes on when the buy names none, and how close to the buy it may sit |
| When it goes on | On a watch, with the buy, or at the fill (a sale needs shares, so a sell goes on once we hold) |

Every one of these shows on Settings → Playbook. A part that isn't on that screen doesn't exist.

## 2. There are no kinds of playbook.

A playbook can say "buy if X". It can say "review if X or Y happens, and here is how to tell which". It can say "add if
X, sell if Y, sell a third if it's up 30%, and hold longer if Z". Each is the same thing: words and triggers. Code never
asks what kind a playbook is, and never limits which triggers one may carry.

## 3. How a stock gets its playbook, and changes it.

- The analyst picks one from its list (Settings → the analyst's playbooks, your setting), by what the stock is and
  what it is doing.
- The save puts the playbook's triggers on the stock, each priced from the stock's chart today. A line the chart can't
  price yet is left off, and the reply says which and why.
- The analyst may move a stock onto another playbook from its list at any time, a watch or a holding, when the stock
  has become a different trade. The move takes the old playbook's lines off and puts the new one's on, the same way.
  One line on the stock's Activity says the move and why.

## 4. A stock's own triggers.

On top of its playbook's, an analyst may write any trigger a stock needs: add if X, sell if Y, trim if up N%, review
if Z. A stock's own trigger beats the playbook's. Several strategies on one stock are several triggers, each with its
reason. Nothing limits the mix.

## 5. When a trigger fires.

The agent gets the stock, its playbook in full, the trigger and its reason, the stock's Activity, and its analyst's
other playbooks in full, as every run that may move a stock does (the Writer, the Holding refresh, After the buy and
the morning run too). The run that sees the stock is the one that moves it. It decides: buy, add, trim, sell, wait, edit the triggers, move the
stock onto another playbook, or let it go. Its note says why.

## 6. The only hard stops.

- **Your settings:** the approval switch, each trigger's On fire, each analyst's sizing, universe and playbook list.
- **What's impossible:** no shares to sell, no cash to buy, a line the chart can't price, an id that doesn't exist.

Anything else is the agent's call, stated in numbers by the tool, and visible in the stock's Activity.

## 7. What this PR changes

- **No kinds of playbook.** The `ways` field, its type, the "is it a watching playbook" check and every branch on it
  are gone (seven places). What a watching playbook waits for is its Review triggers: each reason says what may be starting
  and the playbook the stock moves onto if it's real.
- **Every field on the screen.** Settings → Playbook shows the last hidden one (the floor's chart line) and the
  playbook's id, and a test fails if the schema ever gets a part the screen doesn't show.
- **No code branches on one playbook by name** for the event date. One fact replaces six checks: a playbook whose
  triggers read the event date needs the stock's date, or those triggers can't be priced. (Since the four-gaps PR after
  this one, a save with no date is no longer refused: those triggers stay off and are named, as a line the chart can't
  price is.) The event window is read
  from the stock's own playbook's triggers.
  Today two playbooks' triggers read the date, Before an event and Event watch, so a watch on Event watch now needs
  its date too; before, it could be saved without one, and its triggers on the date couldn't be priced.
- **A Review trigger goes on any stock**, watch or holding. Only what's impossible is refused: a sale, trim or add with no shares, a buy on a stock we own.
- **A Review trigger never blocks a sale.** "Sell if above $X" and "Review if above $Y" can be on the same stock.
- **The words say no kinds** (the move's tool description, the reference page).
- **One catalog.** Every playbook's words and triggers live in one list, in one shape.

## 8. Found, not changed here: yours to decide

Each one is code that limits a playbook or a stock beyond your settings and what's impossible. My recommendation is
after each.

| # | What it does | Where | Recommend |
|---|---|---|---|
| 1 | **One trigger per "slot" on a stock**: one buy at a price, one floor, one sale on the close, one upside sale. A second of the same kind becomes an edit of the first, or is refused, or is dropped silently at the save. "Sell a third at $X and the rest at $Y" works only as trims | `price-levels.ts:88`, `slot.ts:81`, `ops.ts:252, 619`, `defaults.ts:271`, `run-thesis-writer.ts:1065` | Keep one floor (two floors is one floor). Let the rest stack: the stock's own triggers are the analyst's call. Needs its own PR and the ladder tests |
| 2 | **A holding must have a sale on it** (refused with none) | `enter-guard.ts:100` | Make it your setting: "every holding has a floor", on by default |
| 3 | **An analyst's standing rules are keyed by its first playbook** (drift, event, compounder). Rules for a playbook kept outside it | `seat-rules.ts:84`, `seed-analyst.ts` | Move each into its playbook's triggers, or onto the analyst's Triggers tab as your setting. Delete the map |
| 4 | **The stored hold label** is "position" for the compounder and "swing" for the rest. Nothing reads it | `record-thesis.ts:94` | Drop the column (a migration) |
| 5 | **An analyst with no list** gets the eight playbooks that buy, not the four whose triggers only review | `setups.ts` `NONE_CHOSEN` | Your default: say which |
| 6 | ~~**The trigger dialog allows only "Review"** on news, earnings and filing conditions (screen only; the server allows any)~~ **Done** (the four-gaps PR after this one): every measure's action list is gone, the dialog's with it; only `actionProblem` refuses an action | `TriggerDialog.tsx:96` | Allow any action; your On fire setting decides how it runs |
| 7 | **At a buy's fill, every watch line comes off**, Review triggers included | `thesis-flips.ts:131` | Take off only the buy and Stop watching; keep the Review triggers |
| 8 | **At a trim or add fill, every trim (or add) trigger it answered comes off** | `filled.ts:29` | Keep (triggers work like orders), but only the one that fired |
| 9 | **The replay buys half on four playbooks by name** (replay only, not the app) | `market-replay/engine.ts:167` | Read the size from the playbook's rules |
