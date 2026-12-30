/**
 * The run an outside app's calls are recorded on (lib/runs/app-run.ts): opened on its first call of the day, and each
 * call added to its thread as a row of its own, as the run page replays it.
 */
import { prisma } from "@/lib/prisma";
import { CHAT_STATUS } from "@/lib/agent/run-end";
import { callsThread } from "@/lib/agent/engine/calls";
import type { MadeCall } from "@/lib/agent/engine/types";
import type { OwnersAsk } from "@/lib/agent/owners-yes";
import { addToThread } from "@/lib/agent/run-thread";
import type { McpCaller } from "./context";

/** The day's run, made when it isn't there: the row the chat with no analyst pinned makes, on the connection's book. The id decides, so calls that arrive together make one. */
export async function openRun(runId: string, caller: McpCaller): Promise<void> {
  await prisma.researchRun.createMany({
    data: [{
      id: runId,
      userId: caller.userId,
      accountId: caller.accountId,
      source: "MANUAL",
      status: CHAT_STATUS,
      mode: "PRINCIPAL_CHAT",
      environment: caller.environment,
      parameters: { app: caller.clientName },
    }],
    skipDuplicates: true,
  });
}

/** One call on the day's thread. `asked` is the question it put to the owner first, and whether he approved it: the page shows both, as in the chat. */
export async function saveCall(runId: string, call: MadeCall, asked?: { ask: OwnersAsk; approved: boolean }): Promise<void> {
  const [made, answered] = callsThread({ calls: [call] }) as Array<{ content: Array<Record<string, unknown>> }>;
  if (asked) made.content.push({ type: "tool-approval-request", approvalId: `ask-${call.toolCallId}`, toolCallId: call.toolCallId, ask: asked.ask });
  if (asked && !asked.approved) answered.content[0].output = { type: "execution-denied" };
  await addToThread(runId, [made, answered], "mcp");
}
