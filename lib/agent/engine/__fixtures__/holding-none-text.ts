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
    "Until the owner approves, the stock stays yours.\n\nWhen none of your playbooks can manage the trade, that is not a filing. If one of another analyst's can, propose the move. If none can, or the case is broken, say in your note that the stock should be sold and why, and save PASS when the research no longer supports owning it. Name NONE only with your note saying how the trade is managed until it is sold or moved.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Holding refresh's own text as it reads since g-holding-none. */
export const withHoldingNoneHeld = apply(HOLDING_NONE_HELD);
