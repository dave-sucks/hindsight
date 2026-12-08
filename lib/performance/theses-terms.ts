/**
 * The Theses tab's filters and slices, in one client-safe place: the page's
 * server half reads `?status=` against them, the tab draws them.
 */
import type { ThesisState } from "@/lib/performance/theses";

/** The list's slices, by where the stock stands now; `?status=` on the page's link opens one. */
export type StatusSlice = "all" | Extract<ThesisState, "watching" | "holding" | "passed" | "stopped" | "sold">;
export const STATUS_SLICES: Array<{ value: StatusSlice; label: string }> = [
  { value: "all", label: "All" }, { value: "watching", label: "Watching" }, { value: "holding", label: "Holding" },
  { value: "passed", label: "Passed" }, { value: "stopped", label: "Stopped watching" }, { value: "sold", label: "Sold" },
];

/** The toolbar's discovery-agent filter: every agent, none, or one by name. */
export const ALL_AGENTS = "all";
export const NO_AGENT = "none";

/** The toolbar's first-answer filter. */
export type AnswerFilter = "all" | "Watch" | "Pass";
export const ANSWERS: Array<{ value: AnswerFilter; label: string }> = [{ value: "all", label: "All answers" }, { value: "Watch", label: "Watch" }, { value: "Pass", label: "Pass" }];
