/**
 * Dec 10, 2026 (Expert Review ER-149, one loop): the save is submit_thesis's own and its reply lists the stock's
 * triggers, tailored in the same run; a refresh sends what changed. Each old text, then the new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) => pairs.reduce((t, [was, now]) => t.split(was).join(now), text);

/** The research rules since ER-149. */
export const withEr149Research = (text: string) =>
  swap(text, [
    [
      "Every field goes in the one submit_thesis call, every time, on a LONG or a SHORT; each field says what it holds. On a refresh, send a field unchanged when nothing changed it: the company line usually stays the same for years.",
      "A new thesis carries every field, on a LONG or a SHORT; each field says what it holds. A refresh is an edit: send what changed, and a field you leave out keeps what is saved. The company line usually stays the same for years.",
    ],
    [
      "When it is accepted, stop: the stock's triggers as saved come to you next, for edit_triggers.",
      "Once it is accepted, the thesis is saved and its reply lists the stock's triggers: tailor them with edit_triggers, or say in one line that they fit, and stop.",
    ],
  ]);

/** The Writer's and the Holding refresh's own text since ER-149. */
export const withEr149Own = (text: string) =>
  swap(text, [
    [
      "Research first, then one submit_thesis call carrying every field; after the save, edit_triggers.",
      "Research first, then one submit_thesis call carrying every field (on a refresh, what changed); its reply lists the stock's triggers, for edit_triggers.",
    ],
    ["The stock's triggers come back to you, each with when it can fire.", "submit_thesis's reply lists the stock's triggers as saved, each with when it can fire."],
    [
      "research first, then one submit_thesis call carrying every field; after the save, edit_triggers, and propose_move when the stock belongs with another analyst. Start from the stock's row and rewrite your opinion with what is new. Send the company and the KPIs again as they are unless the business or the case changed.",
      "research first, then one submit_thesis call with what changed; its reply lists the holding's triggers, then edit_triggers, and propose_move when the stock belongs with another analyst. Start from the stock's row and rewrite your opinion with what is new. A field you leave out keeps what is saved: leave out the company and the KPIs unless the business or the case changed.",
    ],
  ]);
