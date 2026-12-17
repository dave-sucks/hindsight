/** ER-204 (Dec 17, 2026): its headlines start at the close before the last session, where they started at the last close. */
export const withEr204Reviewer = (text: string) => {
  const from = "each one's headlines since the last close";
  if (!text.includes(from)) throw new Error(`ER-204 text not found: ${from}`);
  return text.split(from).join("each one's headlines since the close before the last session");
};
