/**
 * Dec 16, 2026 (Expert Review ER-196): after the save and its triggers, the run ends with a sentence or two, not the
 * thesis written out again. The old text, then the new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) => pairs.reduce((t, [was, now]) => t.split(was).join(now), text);

/** The research rules since ER-196. */
export const withEr196Research = (text: string) =>
  swap(text, [
    [
      "Once it is accepted, the thesis is saved and its reply lists the stock's triggers: tailor them with edit_triggers, or say in one line that they fit, and stop.",
      "Once it is accepted, the thesis is saved and its reply lists the stock's triggers: tailor them with edit_triggers, or leave them when they fit. Then end with a sentence or two on what you decided and any trigger you changed, and stop: the thesis is saved, so don't write it out again.",
    ],
  ]);
