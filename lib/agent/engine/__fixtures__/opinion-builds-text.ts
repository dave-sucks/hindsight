/** Dec 22, 2026 (ER-263): an opinion's length is said once, in the file a review and the Writer both read. The old text, then the new. */
import { instructionText } from "../instructions";

export const withOpinionBuildsResearch = (text: string) =>
  text
    .replace("in about 150 to 250 words, because every run on the stock reads all of it and a run that looks later writes its own view over it:", "because every run on the stock reads all of it and the runs that look later build on it:")
    .replace('"target" is Wall Street\'s word.\n\n', `"target" is Wall Street's word.\n\n${instructionText("how-an-opinion-builds.md")}\n\n`);
