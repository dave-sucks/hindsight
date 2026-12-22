/**
 * Dec 22, 2026 (Expert Review ER-261): the outlook has five steps, and what each one means is one file (outlook.md) that
 * the opinion's rules import beside conviction's, so the Writer, the Holding refresh and the chat read it too.
 */
import { instructionText } from "../instructions";

const CONVICTION = `\n\n${instructionText("conviction.md")}`;

/** The opinion rules, inside the research rules, since ER-261. */
export const withOutlookSteps = (text: string) => text.split(CONVICTION).join(`\n\n${instructionText("outlook.md")}${CONVICTION}`);
