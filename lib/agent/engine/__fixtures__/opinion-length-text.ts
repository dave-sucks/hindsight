/** Dec 23, 2026: a first opinion may run to about 400 words, and no playbook that fits is one of two things, a pass or a view that waits. The old text, then the new. */
export const withOpinionLengthResearch = (text: string) =>
  text.replace("- Then the reasoning, in a short paragraph or two.", "- Then the reasoning, in two or three short paragraphs.");

export const withPassOrWaitWriter = (text: string) =>
  text.replace(
    "- When none of your playbooks fits, name none. The view stays with no buy and a way back:",
    "- When none of your playbooks fits, name none, and say which of two things it is. When the business fails a test your strategy sets for it, that is a pass, and the opinion says what would have to change. When only the chart, the market or the calendar isn't ready, the view stays with no buy and a way back:",
  );
