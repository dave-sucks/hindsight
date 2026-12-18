/**
 * Dec 18, 2026 (Expert Review ER-217 to ER-221): the Writer writes less. A refresh sends the fields that changed, the
 * bull case is gone, the opinion is about 150 to 250 words, and the line on ending the run moved from the research rules
 * to the accepted save's reply, said last. The old text, then the new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) => pairs.reduce((t, [was, now]) => t.split(was).join(now), text);

/** The research rules, and the opinion rules they import, since ER-217 to ER-221. */
export const withWriterLengthResearch = (text: string) =>
  swap(text, [
    [
      "A refresh is an edit: send what changed, and a field you leave out keeps what is saved. The company line usually stays the same for years.",
      "A refresh is an edit: send the fields that changed, and a field you leave out keeps what is saved. The company line and the belief usually stay the same for years.",
    ],
    ["Cite every bull and bear line,", "Cite every bear line,"],
    [
      " Once it is accepted, the thesis is saved and its reply lists the stock's triggers: tailor them with edit_triggers, or leave them when they fit. Then end with a sentence or two on what you decided and any trigger you changed, and stop: the thesis is saved, so don't write it out again.",
      "",
    ],
    [
      "in about 300 to 450 words, because every run on the stock reads all of it:",
      "in about 150 to 250 words, because every run on the stock reads all of it and a run that looks later writes its own view over it:",
    ],
    ["- Then the reasoning, as short paragraphs.", "- Then the reasoning, in a short paragraph or two."],
    ["The company, the KPIs and the bull and bear cases sit beside the opinion", "The company, the KPIs and the bear case sit beside the opinion"],
  ]);

/** The Writer's and the Holding refresh's own text since ER-217. */
export const withWriterLengthOwn = (text: string) =>
  swap(text, [
    ["(on a refresh, what changed); its reply lists the stock's triggers", "(on a refresh, the fields that changed); its reply lists the stock's triggers"],
    ["each with your reason. If they fit, say so in one line.", "each with your reason."],
    [
      "leave out the company and the KPIs unless the business or the case changed.",
      "leave out the company, the belief, the KPIs and the bear case unless the business or the case changed.",
    ],
  ]);
