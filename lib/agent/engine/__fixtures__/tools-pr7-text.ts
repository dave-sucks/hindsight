/**
 * docs/plans/TOOLS.md, PR 7 (2026-12-10), training: the Portfolio Manager reads the stocks it weighs in full in one
 * call (the rules say what a row leaves out, so its text no longer lists a row's fields); the screen by industry and
 * the look back's last write-up where its job uses them; its write-up is read by its next run and the look back.
 */
const TOOLS_PR7_MANAGER: Array<[string, string]> = [
  [
    "Then get the thesis on the stocks you are weighing: get_theses with their tickers. A holding and a watch come back with the same fields: the belief, the analyst's opinion at the price when it was written, its KPIs, the reason for its conviction, its triggers, the newest notes written on it, Wall Street's view, the chart numbers, the position and any proposal waiting, and the thesis id your note and your trade need. Ask about any stock we own;",
    "Then read the stocks you are weighing in full, together in one call: get_theses with their tickers. A holding and a watch come back the same way. Ask about any stock we own;",
  ],
  [
    "a leader we already watch counts first. A group's lead",
    "a leader we already watch counts first. The screen, by industry, finds the strongest stocks in a group we don't cover. The look back's last write-up names what the desk missed last week and the stocks to act on now: weigh each here and in the queue. A group's lead",
  ],
  ["It is saved as you write it, and your next run reads it first.", "It is saved as you write it, and your next run and the Friday look back read it."],
];

/** The Portfolio Manager's own text with PR 7's sentences. */
export function withToolsPr7Manager(text: string): string {
  return TOOLS_PR7_MANAGER.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`tools-pr7-text: not found: ${was.slice(0, 60)}`);
    return t.split(was).join(is);
  }, text);
}
