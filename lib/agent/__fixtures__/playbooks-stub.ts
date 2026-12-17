import { jsonSchema } from "ai";

/** get_playbooks as a replay's toolset has it: one line for every run, taking any arguments. */
export const PLAYBOOKS_STUB = { execute: async () => "The playbooks.", inputSchema: jsonSchema({ type: "object" }) };
