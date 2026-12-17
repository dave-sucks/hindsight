/**
 * Hindsight Issues ER-139 (2026-12-10), context: the trigger run reads its stock at a row's depth (the_stock_row,
 * lib/agent/engine/agents/trigger-run.ts): each of its own triggers as its sentence with its id and no reason. The fired
 * trigger's note moves to the fire's message (fireMessage), so it is still said once.
 */

/** The stock's row text as the trigger run reads it: every trigger's quoted reason off its line. A row not read stays as it is. */
export function atRowDepth(text: string): string {
  const out = text.replace(/ · \\"(?:[^"\\]|\\.)*?\\" \[id /g, " [id ");
  // A row that wasn't read has no triggers to cut.
  if (out === text && text.includes("[id ")) throw new Error("trigger-run-row-text: no trigger reason found on the row");
  return out;
}
