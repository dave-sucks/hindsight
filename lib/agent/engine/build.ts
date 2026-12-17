/**
 * The engine's request for a run: each fact its record lists, read by its
 * loader for the run's subject (lib/agent/context/), and each up-front call
 * it lists, made through the run's tools (./calls.ts), then put together
 * (./engine.ts).
 */
import { loadContext, type ContextRun } from "@/lib/agent/context";
import { makeCalls } from "./calls";
import { composeAgentRequest, composeNewest, type Loaded } from "./engine";
import type { AgentInput, AgentRecord, BuiltNewest, BuiltRequest } from "./types";

/** The record's calls made (unless the runner made them first), then its facts read, which may read what the calls returned. */
async function readFor(record: AgentRecord, run: ContextRun): Promise<Loaded> {
  const calls = run.calls ?? (record.calls?.length ? await makeCalls(record, run) : null);
  const loaded = await loadContext(record, calls ? { ...run, calls } : run);
  return calls ? { ...loaded, calls } : loaded;
}

/** Read the record's facts and make its calls for the run, then build its request. */
export async function buildAgentRequest(record: AgentRecord, input: AgentInput, run: ContextRun): Promise<BuiltRequest> {
  return composeAgentRequest(record, input, await readFor(record, run));
}

/** A conversation's instructions and what rides on its newest message, its facts read once. */
export async function buildConversation(record: AgentRecord, input: AgentInput, run: ContextRun): Promise<{ request: BuiltRequest; newest: BuiltNewest }> {
  const loaded = await readFor(record, run);
  return { request: composeAgentRequest(record, input, loaded), newest: composeNewest(record, input, loaded) };
}
