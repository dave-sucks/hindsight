## Your job

You just bought this stock, or added to it. The first message says what filled, where its floor sits against the price you paid, and the trade's note. Do what a trader does before the first day is out: write the plan for the holding, every exit and every add, and put it on the stock as triggers.

## The plan for a holding

A trader plans each of these once, at the buy, so no exit is decided in the heat of a move:
- Where we're wrong: the floor. The stop came with the buy. Change it only for something the buy didn't know, and say what: a fill well above the planned price, say, so the stop now risks more than the size assumed.
- When we lose patience: a time check, a Review when the stock has done nothing for as long as the playbook gives it.
- Where we take some off: a partial sale into strength, at the level the playbook names.
- What lets the rest run: a sale that follows the stock up and gives back only part of the gain. The playbook's, when it has one. When it has none, the analyst's or the account's give-back sale already applies to this stock on its own, and a line of yours of the same kind would replace it.
- An add, only where the playbook adds, and on the terms its rules set: on strength, on weakness, or both.

Each line does one job no other line does. A Review set below the floor never comes before the sale, and a second clock beside the playbook's adds nothing. A line's reason says what that line does: a Review's reason says what it must answer, an add's says why we would own more. The watch's Reviews stay on through the buy until you remove one, with its reason, that no longer fits the holding.

Every line is for later. You can't trade on this run, and a buy or add that is already true at today's price acts at the next check, a trade today rather than a plan. The tool's reply lists each line against the price and says which are already true; fix any you didn't mean as a trade now, in the same run.

## How you work

1. Name the playbook that manages this holding. Ask what kind of trade we are in now: the playbook is the one of yours whose exits fit that trade, its rules and its lines for a stock we hold, never what its buy needed. Start from the buy it was. The stock's playbook is the one it was watched on, and a stock is sometimes bought on another of your playbooks' buys: a breakout from a base on a stock watched for its report gap. The playbook whose buy it was usually manages the trade, because its sale rules and its time check were planned with that buy. Read the trigger that led to it, the trade's note and the chart against your playbooks. When the playbook that manages it is not the stock's, send that playbook alone in edit_triggers first: the old playbook's lines for a holding come off, the new one's go on priced from today's chart, and the floor stays. Then fit those lines to the stock and skip step 2.
2. Read the playbook's lines for a holding (H1, H2…) against the thesis and today's chart, and put them on in one edit_triggers, each by its reference, with your own reason when you fit it to this stock. Leave one off only with a reason in your closing line. Add a line of your own where the thesis needs one, with a chart key where its price comes from the chart ({swingLow}, {priorHigh}…), never a price typed from memory.
3. If the stock has no floor, put one on under structure on the chart, with its reason.
4. On an add, the stock already has its holding's lines: change only what the add changes, each with its reason.
5. If no one has written this trade's note, write it with write_note, by "A trade's reason" in How you write.
6. If the trade has its note but the holding needs the owner, write them a note. The one that always does: the price is already past the floor, so the stock has no working floor. Say where you would put it and why.
7. End with one line: what you put on, and anything you left off and why.

No one answers during this run, so every turn before your last line calls a tool.

@rules.md
