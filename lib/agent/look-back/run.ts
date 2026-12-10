/**
 * The look back: one run per traded book, Fridays at 5:00 PM ET (its line in
 * lib/agent/engine/schedule.ts). Its record (lib/agent/engine/agents/look-back.ts)
 * holds its job, the facts it is given and its tools; the agent runner builds
 * its request from it and keeps its books. Its last reply is its write-up,
 * kept in the run's thread and as a RunEvent, as the Portfolio Manager's is
 * (keepWriteup), which the account agents' next runs read (lastWriteups); its
 * suggested chats are its suggest_chat calls, kept in the thread like every
 * tool call.
 *
 * It is a run across the whole account with no analyst of its own, as the
 * Portfolio Manager's is, so its tools are made the way the Portfolio
 * Manager's are (managerArgs), under its own run mode: as an account run (its
 * record's subject), a note it writes is not the analyst's review (the stock's
 * review clock keeps counting), a stock it sends to research goes to the
 * stock's own analyst, and its reads of the theses and its new stocks a run
 * have the account runs' budgets (lib/agent/portfolio-manager/limits.ts).
 * Its record gives it none of the trade tools and no edit_triggers.
 */
import { keepWriteup, managerArgs } from "@/lib/agent/portfolio-manager/run";
import { LOOK_BACK } from "@/lib/agent/engine/agents/look-back";
import type { AgentToRun } from "@/lib/agent/engine/run";

export const LOOK_BACK_RUN_MODE = "LOOK_BACK";

/** The look back as the runner runs it on its own, one saved run per book (runAgentAsRun). */
export const LOOK_BACK_RUN: AgentToRun = {
  record: LOOK_BACK,
  mode: LOOK_BACK_RUN_MODE,
  args: async (book, runId) => ({ ...(await managerArgs(book, runId, { mode: LOOK_BACK_RUN_MODE, record: LOOK_BACK })), source: "look-back" }),
  keep: keepWriteup(LOOK_BACK.name),
};
