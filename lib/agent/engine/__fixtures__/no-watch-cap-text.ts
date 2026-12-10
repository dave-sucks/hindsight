/**
 * ER-127 (2026-12-10), the owner's call: the cap of 8 watched stocks a run is deleted, so the Portfolio Manager's
 * text no longer tells it to choose which watched stocks to read.
 */
const NO_WATCH_CAP_MANAGER: Array<[string, string]> = [
  [" Ask about any stock we own; the tool returns a limited number of watched stocks a run, so choose those.", ""],
];

/** The Portfolio Manager's own text without the cap's sentence. */
export function withNoWatchCapManager(text: string): string {
  return NO_WATCH_CAP_MANAGER.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`no-watch-cap-text: not found: ${was.slice(0, 60)}`);
    return t.split(was).join(is);
  }, text);
}
