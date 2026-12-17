/**
 * The opinion, edited the way Claude Code's Edit edits a file: each edit quotes text from the stored opinion exactly,
 * found there once, and says what replaces it; the edits apply in order, and what no edit quotes stays. A run that
 * read only the opinion's first paragraph used to send one paragraph back as the whole (CSCO, MU, NVDA, Dec 16).
 *
 * A quote is matched against the stored text, then against the text as the reads show it (citation tags and bold
 * marks out, curly quotes as straight, no "…" where the row cut the paragraph), since that is what the run copied from. A quote found nowhere, or in more
 * than one place, can't be applied: the call is refused whole, with the stored opinion to quote from again.
 *
 * Pure: write_note reads the stored opinion, applies the edits here and saves the result.
 */

export interface OpinionEdit {
  old_text: string;
  new_text: string;
}

/** The edited opinion; or why an edit can't be applied, and the stored opinion to quote from again. */
export type EditsApplied = { ok: true; text: string } | { ok: false; why: string; toQuote: string };

/** A citation tag as the reads strip it (stripCitationTags, lib/thesis/clean-text.ts), with the space before it. */
const TAG = /\s*\[(STRUCTURED|WEB)[^\]]*\]/g;
const CURLY: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"' };

/** The text as the reads show it, with each kept character's index in the stored text. */
function asShown(text: string): { shown: string; at: number[] } {
  const dropped = new Set<number>();
  for (const m of text.matchAll(TAG)) for (let i = m.index!; i < m.index! + m[0].length; i++) dropped.add(i);
  for (const m of text.matchAll(/\*\*/g)) dropped.add(m.index!).add(m.index! + 1);
  let shown = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (dropped.has(i)) continue;
    shown += CURLY[text[i]] ?? text[i];
    at.push(i);
  }
  return { shown, at };
}

/** How many times `quote` is in `text`, each start. */
function places(text: string, quote: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + quote.length)) out.push(i);
  return out;
}

/** Where one quote sits in the text, as stored characters; the count when it isn't exactly one place. */
function find(text: string, quote: string): { start: number; end: number } | { found: number } {
  const exact = places(text, quote);
  if (exact.length === 1) return { start: exact[0], end: exact[0] + quote.length };
  if (exact.length > 1) return { found: exact.length };
  const { shown, at } = asShown(text);
  // The row's read ends a cut paragraph with "…", which a quote copied from it carries.
  const q = asShown(quote.replace(/\s*…\s*$/, "")).shown;
  if (!q) return { found: 0 };
  const seen = places(shown, q);
  if (seen.length !== 1) return { found: seen.length };
  return { start: at[seen[0]], end: at[seen[0] + q.length - 1] + 1 };
}

/** The stored opinion, paragraph by paragraph, for a run to quote from again. */
export function opinionToQuote(stored: string | null | undefined): string {
  const paragraphs = (stored ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return paragraphs.length ? `The stored opinion, to quote from:\n\n${paragraphs.join("\n\n")}` : "The stock has no opinion yet: send one edit with an empty old_text.";
}

/** The edits applied in order to the stored opinion. */
export function applyOpinionEdits(stored: string | null | undefined, edits: OpinionEdit[]): EditsApplied {
  const original = stored ?? "";
  let text = original;
  for (const [i, e] of edits.entries()) {
    const which = edits.length > 1 ? `Edit ${i + 1} of the opinion` : "The opinion's edit";
    const after = i > 0 ? ", as the edits before it leave it" : "";
    if (!e.old_text) {
      // As Edit writes a new file from an empty old_string: an empty quote is the whole of an empty opinion.
      if (!text.trim()) {
        text = e.new_text;
        continue;
      }
      return { ok: false, why: `${which} has an empty old_text, and the opinion has text${after}: quote the text it changes.`, toQuote: opinionToQuote(original) };
    }
    const at = find(text, e.old_text);
    if ("found" in at) {
      const why = at.found === 0 ? `quotes text that is not in the stored opinion${after}` : `quotes text found ${at.found} times in the stored opinion${after}: quote more of the sentence around it`;
      return { ok: false, why: `${which} ${why}. Each old_text is copied exactly from the opinion and found there once.`, toQuote: opinionToQuote(original) };
    }
    text = text.slice(0, at.start) + e.new_text + text.slice(at.end);
  }
  return { ok: true, text };
}
