/**
 * Dec 10, 2026 (Expert Review ER-149, change 5): the Writer's ask no longer asks for a research note, which was saved
 * nowhere. The old ask, then the new.
 */
export const withEr149Ask = (text: string) =>
  text.split("Write the research note now, then call submit_thesis.").join("Research the stock, then call submit_thesis.");
