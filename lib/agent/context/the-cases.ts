/**
 * the_cases: every stock held or watched, once, with its analyst, the first
 * sentence of its belief and its KPIs (lib/agent/book.ts), so news is read
 * against what each case hinges on.
 */
import type { Fact } from "./fact";

export const theCases: Fact = {
  account: async (run) => {
    const { loadCases } = await import("@/lib/agent/book");
    return (await loadCases(run.subject)) ?? "## The book, and what each case rests on\nIt couldn't be read this run.";
  },
};
