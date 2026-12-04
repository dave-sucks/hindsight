/**
 * Gap g-sizing-ways (the owner's decision, Dec 3, 2026; built Dec 4): a buy
 * is the analyst's trade size, full or half as the agent picks, and an add is
 * half of it. Nothing is sized from the stop, by conviction or by the market.
 * Each old text, then the new.
 */
import { mostInOneStock, tradeSizeOf } from "@/lib/agent/position-sizing";

export const SIZING_MORNING: ReadonlyArray<readonly [string, string]> = [
  [
    "and compute the ones that are arithmetic (the size of every buy and add).",
    "and compute the ones that are arithmetic (the dollars of every buy and add, from the full or half buy you pick).",
  ],
  [
    "- **The market.** In a cautious market (SPY more than 1% under its 50-day) or a risk-off one (more than 1% under its 200-day), place_trade halves the suggested size on its own. Which buys a market allows is each playbook's to say, in its Needs and its rules: a buy its playbook holds back in this market waits, and you say so on the row.",
    "- **The market.** Which buys a market allows is each playbook's to say, in its Needs and its rules: a buy its playbook holds back in this market waits, and you say so on the row. Whether a buy is full or half is your call, from your strategy's way of sizing and the playbook; when it is half, your note says why.",
  ],
];

export const SIZING_RESEARCH: ReadonlyArray<readonly [string, string]> = [
  [" A move in the price is not a reason for it. It sizes the buy: low conviction buys half, medium three-quarters, high a full position.", " A move in the price is not a reason for it."],
  [
    "You do not size the trade. The run that buys names the holding's sale, and the buy is sized by risk to it, scaled by conviction.",
    "You do not size the trade. The run that buys names the holding's sale and picks a full or half buy of the analyst's trade size.",
  ],
];

export const SIZING_MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "whether this market suits a buy is its playbook's to say, and code sizes a buy at half while the market is cautious.",
    "whether this market suits a buy is its playbook's to say, and whether it is a full or half buy is yours, said in your note.",
  ],
  ["Code sizes every buy and add.", "A buy is its analyst's trade size, full or half as you pick; an add is half of it."],
];

function apply(pairs: ReadonlyArray<readonly [string, string]>, text: string): string {
  return pairs.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`the text has no "${was.slice(0, 40)}"`);
    return t.split(was).join(is);
  }, text);
}

export const withSizingMorning = (text: string) => apply(SIZING_MORNING, text);
export const withSizingResearch = (text: string) => apply(SIZING_RESEARCH, text);
export const withSizingManager = (text: string) => apply(SIZING_MANAGER, text);

const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * The analyst's brief: its band and most in one stock (0 read as twice the
 * largest trade) become its trade size and most in one stock, adds included.
 */
export function withTradeSize(text: string, analyst: object): string {
  const a = analyst as { tradeSize?: unknown; maxPositionTotal?: unknown };
  const num = (v: unknown) => (v == null || v === "" ? undefined : Number(v));
  const sizes = { tradeSize: num(a.tradeSize), maxPositionTotal: num(a.maxPositionTotal) };
  const band = /- (?:Position size: \$[\d,]+–\$[\d,]+ per entry \(place_trade sizes every buy inside this band by risk\)|Max position size: \$[\d,]+)\n- Most in one stock: \$[\d,]+/;
  if (!band.test(text)) throw new Error("the brief has no sizing lines");
  return text.replace(
    band,
    `- Trade size: ${$(tradeSizeOf(sizes))} a full buy, half of it a half buy; an add is half\n- Most in one stock: ${$(mostInOneStock(sizes))}, adds included`,
  );
}
