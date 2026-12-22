/**
 * The five steps of a stock's outlook, best first, and how each is written:
 * "very bullish" in what an agent reads, "Very bullish" on a screen. What each
 * step means is in lib/agent/engine/agents/outlook.md. Import-free, so the
 * client bundle can use it.
 */
export const OUTLOOKS = ["VERY_BULLISH", "BULLISH", "NEUTRAL", "BEARISH", "VERY_BEARISH"] as const;
export type Outlook = (typeof OUTLOOKS)[number];

/** "VERY_BULLISH" → "very bullish". */
export const outlookWords = (outlook: string): string => outlook.toLowerCase().replace(/_/g, " ");

/** "VERY_BULLISH" → "Very bullish". */
export const outlookLabel = (outlook: string): string => {
  const words = outlookWords(outlook);
  return words.charAt(0).toUpperCase() + words.slice(1);
};
