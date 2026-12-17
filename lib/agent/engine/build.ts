/**
 * The engine's request for a run: each up-front call its record lists, made
 * through the run's tools (./calls.ts), then put together (./engine.ts).
 */
import { makeCalls } from "./calls";
import { composeAgentRequest, composeNewest, type Loaded } from "./engine";
import type { AgentInput, AgentRecord, BuiltNewest, BuiltRequest, UpFrontRun } from "./types";

/** The record's calls made, unless the runner made them first; a run about another subject than its record's is refused. */
async function readFor(record: AgentRecord, run: UpFrontRun): Promise<Loaded> {
  if (run.subject.kind !== record.subject) throw new Error(`${record.id} is about ${record.subject}, and its run is about ${run.subject.kind}`);
  const calls = run.calls ?? (record.calls?.length ? await makeCalls(record, run) : null);
  return calls ? { calls } : {};
}

/** Make the record's calls for the run, then build its request. */
export async function buildAgentRequest(record: AgentRecord, input: AgentInput, run: UpFrontRun): Promise<BuiltRequest> {
  return composeAgentRequest(record, input, await readFor(record, run));
}

/** A conversation's instructions and what rides on its newest message, its calls made for it. */
export async function buildConversation(record: AgentRecord, input: AgentInput, run: UpFrontRun): Promise<{ request: BuiltRequest; newest: BuiltNewest }> {
  const loaded = await readFor(record, run);
  return { request: composeAgentRequest(record, input, loaded), newest: composeNewest(record, input, loaded) };
}
