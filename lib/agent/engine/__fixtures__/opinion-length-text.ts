/** Dec 23, 2026: a first opinion may run to about 400 words, and a business that fails its analyst's own test is a pass. The old text, then the new. */
export const withOpinionLengthResearch = (text: string) =>
  text.replace("- Then the reasoning, in a short paragraph or two.", "- Then the reasoning, in two or three short paragraphs.");

export const withPassOrWaitWriter = (text: string) =>
  text.replace(
    "A view with no buy yet is not a pass: pass when the research doesn't support a view, not when the view isn't ready to price.",
    "A view with no buy yet is not a pass. Pass when the research doesn't support a view, or when the business fails a test your strategy sets for it, and let the KPI lines say what would have to change. A chart, a market or a calendar that isn't ready, or a test you couldn't check, is a view that waits.",
  );
