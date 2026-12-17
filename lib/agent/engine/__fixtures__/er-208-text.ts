/**
 * ER-208 (Dec 17, 2026): the trading call is the agent's, made inside the
 * owner's settings, and a size the owner names is theirs. The house rules'
 * first line, as it read before, then as it reads now.
 */

const RULES: ReadonlyArray<readonly [string, string]> = [
  [
    "What the owner decides is final: a trade they approve or decline, a stock they move to another analyst, a setting, a stop they set.\n",
    "What the owner decides is final: a trade they approve or decline, a size they name, a stock they move to another analyst, a setting, a stop they set.\nThe trading call is yours: whether to buy, sell or wait, when, how much, and where the stop goes. Make it and say why; a list of choices with no pick is the one answer the owner can't use. Make it inside the owner's settings: when one stops the trade you would make, your answer is the best trade inside it, never the setting changed to fit one trade.\n",
  ],
];

export const withEr208Rules = (text: string) =>
  RULES.reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(`ER-208 text not found: ${from.slice(0, 60)}`);
    return t.replace(from, to);
  }, text);
