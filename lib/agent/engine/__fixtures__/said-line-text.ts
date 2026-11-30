/**
 * The trigger run's line on the row's `said` (2026-11-30): since #1083 the row's Activity leaves
 * out other triggers' fires, so the line names what it does carry, the principal's notes and
 * declines. The engine tests apply it to the old builder's text as a documented move.
 */
const WAS =
  "   - When the row's `said` lists the principal's decisions or other triggers fired since the last answer, your note answers what each asks (an earnings date coming, a gain to reassess, a drop to explain) inside the story of the stock, not as a list of the triggers.";
const IS = "   - When the row's `said` lists a note or a decline of the principal's since the last answer, your note answers what each asks inside the story of the stock, not as a list.";

export function withSaidLine(text: string): string {
  return text.split(WAS).join(IS);
}
