/**
 * g-holding-none (built Dec 4, 2026): a held stock's playbook is the plan for the trade we are in, never picked as a
 * watch's is by today's chart; a weak chart is what its sell lines are for, and "none of mine can manage it" is not a
 * filing. Each old text, then the new.
 */
export const HOLDING_NONE_HELD: ReadonlyArray<readonly [string, string]> = [
  [
    `- Is it still the stock its playbook is for? Read it against what the playbook needs (its "Needs" line) and what failure looks like on it, with the stock's data and its returns. A holding is sold by its playbook's lines, so a stock managed by the rules of a kind of stock it no longer is gets sold at the wrong time. If it now behaves like another kind of stock, switch it: name the playbook it fits in setup_id, or NONE when none of yours does, and say why in your note. A brief that asks for a new playbook is one more piece of evidence; the choice is yours.`,
    `- Which playbook manages this trade? A held stock's playbook is the plan for the trade we are in, not a buy signal: it is the playbook the stock was bought on (the trade we're in says which), or, when that isn't one of yours or none was named, the one of yours whose holding lines fit this trade: what kind of stock it is, where we bought it, our floor, how long we have held it. Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup. A weak chart, a broken trend or a stock under its averages doesn't take a holding off its playbook: that is what the playbook's sell lines are for, and they say whether to sell. Switch it in setup_id only when the business or the way the stock trades has become another kind of stock than the playbook manages, and say why in your note. A brief that asks for a new playbook is one more piece of evidence; the choice is yours.`,
  ],
  [
    "Until the owner approves, the stock stays yours.",
    "Until the owner approves, the stock stays yours.\n\nWhen none of your playbooks can manage the trade, that is not a filing. If one of another analyst's can, propose the move; on a stock the owner moved to you, name the one of yours whose holding lines come closest. If the case is broken, say in your note that the stock should be sold, and why: the owner decides the sale, and the playbook keeps managing the trade until then. Name NONE only with your note saying how the trade is managed until it is sold or moved.",
  ],
  // Review of #1259: the owner's move stands, and a pass keeps the plan.
  ["- Is it still this analyst's stock? When none of your playbooks fits it", "- Is it still this analyst's stock? A stock the owner moved to you is (the trade we're in says when): their move is final. Otherwise, when none of your playbooks fits it"],
  [
    "PASS is a real answer: use it when the research no longer supports owning the stock from your strategy's angle. A different direction",
    "PASS is a real answer: use it when the research no longer supports owning the stock from your strategy's angle, and say in your note that it should be sold and why. It doesn't drop the plan: the stock keeps its playbook until it is sold. A different direction",
  ],
];

/** Review of #1259: a stock the owner moves is among what the owner decides, in the shared rules every agent reads. */
export const OWNERS_MOVE_RULES: ReadonlyArray<readonly [string, string]> = [
  ["What the owner decides is final: a trade they approve or decline, a setting, a stop they set.", "What the owner decides is final: a trade they approve or decline, a stock they move to another analyst, a setting, a stop they set."],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Holding refresh's own text as it reads since g-holding-none. */
export const withHoldingNoneHeld = apply(HOLDING_NONE_HELD);

/** The shared rules as they read since the review of #1259. */
export const withOwnersMoveRules = apply(OWNERS_MOVE_RULES);

/**
 * g-holding-none, second pass (Dec 5, 2026): on Dec 4 the three refreshes still filed NONE, MU because "it fails the
 * Trend Template": a holding is judged by how a playbook manages a trade, never by what a buy needs, and one with no
 * playbook is given one. Each old text, then the new.
 */
export const HOLDING_LINES_HELD: ReadonlyArray<readonly [string, string]> = [
  [
    "Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup. A weak chart, a broken trend or a stock under its averages doesn't take a holding off its playbook: that is what the playbook's sell lines are for, and they say whether to sell. Switch it in setup_id only when the business or the way the stock trades has become another kind of stock than the playbook manages, and say why in your note.",
    "Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup or passes what a buy needs: a stock that is down fails every buy's checklist. Judge each of your playbooks by how it manages a trade: its rules and its lines for a stock we hold. A weak chart, a broken trend or a stock under its averages doesn't take a holding off its playbook: that is what the playbook's sell lines are for, and they say whether to sell. A stock we hold with no playbook has no plan for the trade: name one in setup_id, and its lines for a holding go on. One that has a playbook switches it only when the business or the way the stock trades has become another kind of stock than the playbook manages. Either way, say why in your note.",
  ],
  [
    "If the case is broken, say in your note that the stock should be sold, and why: the owner decides the sale, and the playbook keeps managing the trade until then. Name NONE only with your note saying how the trade is managed until it is sold or moved.",
    "If the case is broken, still name the playbook that manages the trade, and say in your note that the stock should be sold, and why: the owner decides the sale, and the playbook's lines manage the trade until then. NONE is for a stock no playbook can manage, with your note saying how the trade is managed until it is sold or moved.",
  ],
];

/** The Holding refresh's own text as it reads since g-holding-none's second pass. */
export const withHoldingLinesHeld = apply(HOLDING_LINES_HELD);

/**
 * g-holding-none, third pass (Dec 5, 2026): after the second pass went live the 10:35 PM refreshes still filed MU and
 * NVDA under none, judging each playbook by today's chart and keeping their last opinion's call. The playbook is decided
 * afresh from how the trade was bought (its playbook and the buy's own reason); the last call is one opinion. Old, new.
 */
export const HOLDING_THIRD_PASS: ReadonlyArray<readonly [string, string]> = [
  [
    "A held stock's playbook is the plan for the trade we are in, not a buy signal: it is the playbook the stock was bought on (the trade we're in says which), or, when that isn't one of yours or none was named, the one of yours whose holding lines fit this trade: what kind of stock it is, where we bought it, our floor, how long we have held it. Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup or passes what a buy needs: a stock that is down fails every buy's checklist.",
    "A held stock's playbook is the plan for the trade we are in, not a buy signal: how we add to it, trim it and sell it. Decide it afresh on every refresh, from the trade we're in and your playbooks' rules and lines for a stock we hold; what the stock's row or your last opinion says about its playbook is one more opinion, not a fact. Start from how the trade was bought: the playbook it was bought on, and the buy's own reason (the trade we're in gives both). When that playbook is one of yours, it manages the trade. When it isn't, or none was named, name the one of yours that manages the same kind of buy: what kind of stock it is, what the buy was waiting for, where we bought and added, our floor, how long we have held it. Never pick it the way a watch's is picked, by whether today's chart shows a fresh setup or passes what a buy needs: a stock that is down fails every buy's checklist, and a playbook's description says what its buy looks for.",
  ],
  [
    "doesn't take a holding off its playbook: that is what",
    "doesn't take a holding off its playbook or leave it with none: that is what",
  ],
];

/** The Holding refresh's own text as it reads since g-holding-none's third pass. */
export const withHoldingThirdPass = apply(HOLDING_THIRD_PASS);
